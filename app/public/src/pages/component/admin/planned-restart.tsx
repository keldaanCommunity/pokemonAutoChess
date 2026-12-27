import { useState } from "react"
import { useTranslation } from "react-i18next"
import { schedulePlannedRestart } from "../../../network"

export default function PlannedRestart() {
  const { t } = useTranslation()
  const [date, setDate] = useState<string>("")
  const [reason, setReason] = useState<string>("")
  const [error, setError] = useState<string | null>(null)
  const [scheduled, setScheduled] = useState(false)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const parsedDate = new Date(date)
    if (!date || !Number.isFinite(parsedDate.getTime())) {
      setError(t("admin_panel.restart_invalid_date"))
      return
    }
    if (parsedDate.getTime() <= Date.now()) {
      setError(t("admin_panel.restart_invalid_date"))
      return
    }
    const trimmedReason = reason.trim()
    if (!trimmedReason) {
      setError(t("admin_panel.restart_invalid_reason"))
      return
    }
    setError(null)
    setScheduled(false)
    schedulePlannedRestart({
      date: parsedDate.toISOString(),
      reason: trimmedReason.slice(0, 250)
    })
    setDate("")
    setReason("")
    setScheduled(true)
  }

  return (
    <div className="planned-restart-admin">
      <form
        className="planned-restart-form"
        onSubmit={submit}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "1em"
        }}
      >
        <label>
          {t("admin_panel.restart_date")}{" "}
          <input
            type="datetime-local"
            required
            value={date}
            onChange={(event) => {
              setDate(event.target.value)
              setScheduled(false)
            }}
          />
        </label>
        <label>
          {t("admin_panel.restart_reason")}{" "}
          <input
            type="text"
            required
            maxLength={250}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setScheduled(false)
            }}
          />
        </label>
        {error && <p className="error">{error}</p>}
        {scheduled && <p>{t("admin_panel.restart_scheduled")}</p>}
        <button
          type="submit"
          className="bubbly blue"
          style={{ alignSelf: "start" }}
        >
          {t("admin_panel.schedule_restart")}
        </button>
      </form>
    </div>
  )
}
