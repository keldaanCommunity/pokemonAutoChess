import { t } from "i18next"
import { useEffect, useRef, useState } from "react"
import { Tab, TabList, TabPanel, Tabs } from "react-tabs"
import { getCurrentGameEvent } from "../../../../../config"
import type { TournamentSchema } from "../../../../../models/colyseus-models/tournament"
import { GameEvent } from "../../../../../types/events"
import { useAppSelector } from "../../../hooks"
import { cc } from "../../utils/jsx"
import { Announcements } from "./announcements"
import { Expeditions } from "./expeditions"
import { Pokepals } from "./pokepals"
import { RainbowPeak } from "./rainbow-peak"
import { TournamentsList } from "./tournaments-list"
import { TwitchStreams } from "./twitch-streams"
import { useUnreadAnnouncements } from "./use-unread-announcements"
import { VictoryRoad } from "./victory-road"

export function EventsMenu() {
  const user = useAppSelector((state) => state.network.profile)
  const tournaments: TournamentSchema[] = useAppSelector(
    (state) => state.lobby.tournaments
  )
  const [showTwitchTab, setShowTwitchTab] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const currentGameEvent = getCurrentGameEvent()
  const { unreadIds, markAsRead } = useUnreadAnnouncements()
  const announcementsTabIndex = showTwitchTab ? 1 : 0
  const isAnnouncementsSelected = selectedIndex === announcementsTabIndex
  const unreadIdsRef = useRef(unreadIds)
  const markAsReadRef = useRef(markAsRead)
  const wasAnnouncementsSelectedRef = useRef(isAnnouncementsSelected)

  const hasTournamentTab = tournaments.length > 0
  const tabCount = 2 + (hasTournamentTab ? 1 : 0) + (showTwitchTab ? 1 : 0)

  useEffect(() => {
    let isMounted = true

    async function fetchTwitchStreams() {
      try {
        const response = await fetch(
          `/twitch/streams?t=${Math.floor(Date.now() / 300000)}`
        )
        const data = (await response.json()) as { streams: unknown[] }
        if (isMounted) {
          setShowTwitchTab((data.streams?.length ?? 0) > 0)
        }
      } catch {
        if (isMounted) {
          setShowTwitchTab(false)
        }
      }
    }

    fetchTwitchStreams()
    const interval = setInterval(fetchTwitchStreams, 1000 * 60 * 2)

    return () => {
      isMounted = false
      clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (selectedIndex >= tabCount) {
      setSelectedIndex(Math.max(0, tabCount - 1))
    }
  }, [selectedIndex, tabCount])

  useEffect(() => {
    const wasSelected = wasAnnouncementsSelectedRef.current
    wasAnnouncementsSelectedRef.current = isAnnouncementsSelected
    if (wasSelected && !isAnnouncementsSelected) {
      markAsRead(unreadIdsRef.current)
    }
  }, [isAnnouncementsSelected, markAsRead])

  useEffect(() => {
    return () => {
      if (wasAnnouncementsSelectedRef.current) {
        markAsReadRef.current(unreadIdsRef.current)
      }
    }
  }, [])

  return (
    <Tabs
      className="my-container events-menu custom-bg hidden-scrollable"
      onSelect={(index) => setSelectedIndex(index)}
      selectedIndex={selectedIndex}
    >
      <h2>{t("events")}</h2>
      <TabList>
        {showTwitchTab && (
          <Tab>
            <span>{t("twitch_streams.title")}</span>
          </Tab>
        )}
        <Tab>
          <span className="announcements-tab-title">
            {t("announcements")}
            {unreadIds.length > 0 && (
              <span
                className={cc("announcements-notification", {
                  "has-unread": unreadIds.length > 0
                })}
                title={`${unreadIds.length} ${t("new")}`}
              >
                <img src="/assets/ui/megaphone.svg" alt="" />
                <span className="announcements-notification-count">
                  {unreadIds.length}
                </span>
              </span>
            )}
          </span>
        </Tab>
        {tournaments.length > 0 && (
          <Tab>
            <span>{t("game_modes.TOURNAMENT")}</span>
          </Tab>
        )}
        {currentGameEvent === GameEvent.EXPEDITIONS && (
          <Tab>
            <span>{t("expeditions.title")}</span>
          </Tab>
        )}
        {currentGameEvent === GameEvent.VICTORY_ROAD && (
          <Tab>
            <span>{t("victory_road.title")}</span>
          </Tab>
        )}
        {currentGameEvent === GameEvent.POKEPALS && (
          <Tab>
            <span>{t("pokepals.title")}</span>
          </Tab>
        )}
        {currentGameEvent === GameEvent.RAINBOW_PEAK && (
          <Tab>
            <span>{t("rainbow_peak.title")}</span>
          </Tab>
        )}
      </TabList>
      {showTwitchTab && (
        <TabPanel>
          <TwitchStreams />
        </TabPanel>
      )}
      <TabPanel>
        <Announcements />
      </TabPanel>
      {tournaments.length > 0 && (
        <TabPanel>
          <TournamentsList />
        </TabPanel>
      )}
      {currentGameEvent === GameEvent.EXPEDITIONS && (
        <TabPanel>
          <Expeditions />
        </TabPanel>
      )}
      {currentGameEvent === GameEvent.VICTORY_ROAD && (
        <TabPanel>
          <VictoryRoad />
        </TabPanel>
      )}
      {currentGameEvent === GameEvent.POKEPALS && (
        <TabPanel>
          <Pokepals />
        </TabPanel>
      )}
      {currentGameEvent === GameEvent.RAINBOW_PEAK && (
        <TabPanel>
          <RainbowPeak />
        </TabPanel>
      )}
      {!user && <p className="subtitle">{t("loading")}</p>}
    </Tabs>
  )
}
