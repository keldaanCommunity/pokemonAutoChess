export function isValidDate(date: Date | number): boolean {
  if (typeof date === "number") date = new Date(date)
  return !isNaN(date.getTime())
}

export const formatEnglishDate = (date: string) =>
  new Date(date).toLocaleString("en-US", {
    timeZoneName: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  })
