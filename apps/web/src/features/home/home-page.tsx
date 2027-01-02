import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAmmoData,
  useHideoutData,
  useHideoutLog,
  useMapData,
  usePlayerProfile,
  useQuestData,
  useQuestProgress,
  useSiteData,
} from "@tarkov/data";
import { useSavedBuilds } from "../builds/saved-builds.js";
import { PAGE } from "../nav/page.js";
import { questBook } from "../quests/book.js";
import { failExcluded } from "../quests/changes.js";
import { stepsLeft } from "../quests/steps.js";
import { questMaps } from "../quests/maps.js";
import { questView, type QuestView } from "../quests/view.js";
import { Block, type BlockQuery } from "./block.js";
import { HomeBuilds } from "./builds.js";
import { HomeHideout } from "./hideout-panel.js";
import { homeHideout } from "./hideout-view.js";
import { HomeKeep } from "./keep-panel.js";
import { keepRows } from "./keep.js";
import { HomeMaps } from "./map-links.js";
import { HomePrompts, type Prompt } from "./prompts.js";
import { HomeRaid } from "./raid-panel.js";
import { HOME_TITLE } from "./title.js";
import { Trouble } from "./trouble.js";
import { HomeRounds } from "./rounds.js";
import { HomeWelcome } from "./welcome.js";

/** `/`: what to do, take, keep, build and load next, or how to start. */
export function HomePage() {
  const { hasProfile } = usePlayerProfile();
  const { hasLog } = useHideoutLog();
  const { progress } = useQuestProgress();
  const { builds } = useSavedBuilds();
  const isNew = !hasProfile && !hasLog && progress.active.length === 0 && builds.length === 0;
  const [wasNew] = useState(isNew);
  return isNew ? <FirstVisit /> : <Companion takesFocus={wasNew} />;
}

function FirstVisit() {
  const site = useSiteData();
  return (
    <div className={PAGE}>
      <HomeWelcome site={site.data} />
      <Maps />
    </div>
  );
}

/** `takesFocus`: what the player pressed on the first visit's page is gone. */
function Companion({ takesFocus }: { takesFocus: boolean }) {
  const { gate, hasProfile } = usePlayerProfile();
  const { progress: log } = useQuestProgress();
  const { log: hideoutLog, hasLog } = useHideoutLog();
  const { builds } = useSavedBuilds();
  const asksQuests = log.active.length > 0;
  const quests = useQuestData({ enabled: asksQuests });
  const hideout = useHideoutData({ enabled: hasLog });

  const view = useMemo(() => {
    if (quests.data === undefined) return null;
    const book = questBook(quests.data);
    return questView({ book, progress: failExcluded(book, log), gate });
  }, [quests.data, log, gate]);
  const hideoutView = useMemo(
    () =>
      hideout.data === undefined
        ? null
        : homeHideout(hideout.data, hideoutLog, gate, quests.data, log),
    [hideout.data, hideoutLog, gate, quests.data, log],
  );
  const keep = useMemo(() => keepRows(view, hideoutView), [view, hideoutView]);
  const gunsmith = useMemo(
    () =>
      view === null
        ? []
        : view.yours.filter((quest) =>
            stepsLeft(view.progress, quest).some((step) => step.kind === "buildWeapon"),
          ),
    [view],
  );

  // Until the quests are in, it counts as having them.
  const hasQuests = asksQuests && (view === null || view.yours.length > 0);
  const hasBuilds = builds.length > 0;
  const wants: Prompt[] = [
    ...(hasProfile ? [] : (["level"] as const)),
    ...(hasQuests || hasLog ? [] : (["import"] as const)),
    ...(hasQuests ? [] : (["quests"] as const)),
    ...(hasLog ? [] : (["hideout"] as const)),
    ...(hasBuilds ? [] : (["builds"] as const)),
  ];
  const isWaiting = (asksQuests && quests.isLoading) || (hasLog && hideout.isLoading);
  const missing = [
    ...(asksQuests && quests.data === undefined ? ["quests"] : []),
    ...(hasLog && hideout.data === undefined ? ["hideout"] : []),
  ];
  const showsKeep = keep.length > 0 || isWaiting;
  return (
    <div className={PAGE}>
      {hasQuests ? (
        <Raid view={view} quests={quests} asked={log.active.length} />
      ) : (
        <Start takesFocus={takesFocus} hasLog={hasLog} />
      )}
      {wants.length > 0 && <HomePrompts wants={wants} />}
      {(showsKeep || hasLog) && (
        <div className="grid grid-cols-2 items-stretch gap-4 max-[53.75rem]:grid-cols-1">
          {showsKeep && (
            <Block
              title="Keep these if you find them"
              rows={6}
              queries={[]}
              extras={[quests, hideout]}
              className={hasLog ? undefined : "col-span-full"}
            >
              {() => <HomeKeep rows={keep} missing={missing} className="h-full" />}
            </Block>
          )}
          {hasLog && (
            <Block
              title="Hideout"
              rows={6}
              queries={[hideout]}
              extras={[quests]}
              className={showsKeep ? undefined : "col-span-full"}
            >
              {() => hideoutView !== null && <HomeHideout view={hideoutView} className="h-full" />}
            </Block>
          )}
        </div>
      )}
      {(hasBuilds || gunsmith.length > 0) && <HomeBuilds gunsmith={gunsmith} />}
      {!hasBuilds && <Rounds />}
      {!hasQuests && <Maps />}
    </div>
  );
}

function Start({ takesFocus, hasLog }: { takesFocus: boolean; hasLog: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) title.current?.focus();
  }, [takesFocus]);
  return (
    <div>
      <h1 ref={title} tabIndex={-1} className={`${HOME_TITLE} outline-none`}>
        What are you working on?
      </h1>
      <p className="mt-1 text-[var(--color-foreground-2)]">
        {hasLog
          ? "Add your quests, and this page says what to do, take and keep next."
          : "Add your quests and hideout, and this page says what to do, take and keep next."}
      </p>
    </div>
  );
}

/** About as high as the raid of a player with this many quests, so that little moves. */
const raidHeight = (quests: number): string =>
  quests > 5
    ? "min-h-[36rem] max-[73.75rem]:min-h-[52rem] max-sm:min-h-[90rem]"
    : "min-h-[18rem] max-[53.75rem]:min-h-[60rem] max-sm:min-h-[44rem]";

function Raid({
  view,
  quests,
  asked,
}: {
  view: QuestView | null;
  quests: BlockQuery;
  /** How many quests the player has, which is known before what they are. */
  asked: number;
}) {
  const maps = useMapData();
  const isOnMap = view === null || questMaps(view).length > 0;
  return (
    <Block
      title="Your quests"
      rows={8}
      queries={[quests]}
      extras={isOnMap ? [maps] : []}
      // What to do and take is worth more than a page that keeps still.
      patience={1500}
      above={<h1 className={`${HOME_TITLE} mb-3.5 max-[73.75rem]:mb-[4.5rem]`}>Next raid</h1>}
      panelClassName={raidHeight(asked)}
    >
      {(askAgain) =>
        view !== null && (
          <HomeRaid
            maps={maps.data ?? null}
            trouble={
              maps.isLoading ? (
                <p role="status">Loading the map</p>
              ) : (
                maps.error !== null && (
                  <Trouble what="The map" error={maps.error} onRetry={askAgain} />
                )
              )
            }
            view={view}
          />
        )
      }
    </Block>
  );
}

function Rounds() {
  const { gate } = usePlayerProfile();
  const ammo = useAmmoData();
  return (
    <Block
      title={gate === null ? "Best rounds traders sell" : "Best rounds you can buy now"}
      rows={6}
      queries={[ammo]}
      panelClassName="max-[53.75rem]:min-h-[24rem] max-sm:min-h-[44rem]"
    >
      {() => ammo.data !== undefined && <HomeRounds data={ammo.data} gate={gate} />}
    </Block>
  );
}

function Maps() {
  const site = useSiteData();
  return (
    <Block title="Open a map" rows={2} queries={[site]}>
      {() => site.data !== undefined && <HomeMaps maps={site.data.maps} />}
    </Block>
  );
}
