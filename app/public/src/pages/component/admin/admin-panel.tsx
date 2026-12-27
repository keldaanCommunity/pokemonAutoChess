import { useTranslation } from "react-i18next"
import { Tab, TabList, TabPanel, Tabs } from "react-tabs"
import Maintenance from "./maintenance"
import PlannedRestart from "./planned-restart"
import { TournamentsAdmin } from "./tournaments-admin"
import "./admin-panel.css"

export default function AdminPanel() {
  const { t } = useTranslation()
  return (
    <div className="admin-panel">
      <Tabs>
        <TabList>
          <Tab>{t("admin_panel.tournaments_tab")}</Tab>
          <Tab>{t("admin_panel.maintenance_tab")}</Tab>
          <Tab>{t("admin_panel.planned_restart_tab")}</Tab>
        </TabList>

        <TabPanel>
          <TournamentsAdmin />
        </TabPanel>
        <TabPanel>
          <Maintenance />
        </TabPanel>
        <TabPanel>
          <PlannedRestart />
        </TabPanel>
      </Tabs>
    </div>
  )
}
