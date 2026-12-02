import { CalendarIcon } from "@sanity/icons/Calendar";
import { defineArrayMember, defineField, defineType } from "sanity";

export const workshopSession = defineType({
  name: "workshopSession", title: "Session", type: "object", icon: CalendarIcon,
  fields: [
    defineField({ name: "sourceDateLabel", title: "Date and time description", type: "string", description: "Shown when dates are still being planned, for example ‘Saturday afternoons in June’." }),
    defineField({ name: "dateStatus", title: "Are the dates confirmed?", type: "string", initialValue: "unconfirmed", options: { list: [{ title: "Still being planned", value: "unconfirmed" }, { title: "Confirmed", value: "confirmed" }], layout: "radio" }, validation: r => r.required() }),
    defineField({ name: "startsAt", title: "Starts", type: "datetime", description: "Choose the full date and time, including the year." }),
    defineField({ name: "endsAt", title: "Ends", type: "datetime" }),
  ],
  validation: r => r.custom(value => {
    if (value?.dateStatus !== "confirmed") return true;
    const start = Date.parse(String(value.startsAt ?? ""));
    const end = Date.parse(String(value.endsAt ?? ""));
    return Number.isFinite(start) && end > start || "Confirmed sessions need a start and end time. The end must be after the start.";
  }),
  preview: {
    select: { title: "sourceDateLabel", status: "dateStatus", start: "startsAt" },
    prepare: v => ({ title: v.title || (v.start ? new Date(v.start).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }) : "New session"), subtitle: v.status === "confirmed" ? "Confirmed" : "Dates being planned" }),
  },
});

const imageFields = [defineField({ name: "alt", type: "string", title: "Image description", description: "Describe the image for visitors who cannot see it.", validation: r => r.required() })];
const registrationChoices = [
  { title: "Not announced yet", value: "unconfirmed" },
  { title: "Open for booking", value: "open" },
  { title: "Waitlist", value: "waitlist" },
  { title: "Sold out", value: "soldOut" },
  { title: "Booking closed", value: "closed" },
  { title: "Cancelled", value: "cancelled" },
  { title: "Past workshop", value: "archived" },
];
export const workshop = defineType({
  name: "workshop", title: "Workshop", type: "document", icon: CalendarIcon,
  groups: [
    { name: "content", title: "Workshop details", default: true },
    { name: "schedule", title: "Dates & booking" },
  ],
  fields: [
    defineField({ name: "title", title: "Workshop name", type: "string", group: "content", validation: r => r.required() }),
    defineField({ name: "slug", title: "Page address", type: "slug", group: "content", description: "Choose Generate to create an address from the workshop name. Keep it unchanged once shared.", options: { source: "title" }, validation: r => r.required() }),
    defineField({ name: "category", title: "Workshop category", type: "string", group: "content", validation: r => r.required() }),
    defineField({ name: "instructor", title: "Instructor", type: "string", group: "content", validation: r => r.required() }),
    defineField({ name: "coverImage", title: "Cover photo", type: "image", group: "content", options: { hotspot: true }, fields: imageFields, validation: r => r.required() }),
    defineField({ name: "gallery", title: "More photos", type: "array", group: "content", description: "Drag photos to change their order.", of: [defineArrayMember({ type: "image", options: { hotspot: true }, fields: imageFields })] }),
    defineField({ name: "shortDescription", title: "Short introduction", type: "text", rows: 4, group: "content", description: "A brief summary for the website calendar.", validation: r => r.required() }),
    defineField({ name: "fullDescription", title: "Full description", type: "array", group: "content", of: [defineArrayMember({ type: "block" })], validation: r => r.required() }),
    defineField({ name: "sessions", title: "Workshop dates", type: "array", group: "schedule", of: [defineArrayMember({ type: "workshopSession" })], validation: r => r.required().min(1) }),
    defineField({ name: "optionalOfficeHours", title: "Optional office hours", type: "workshopSession", group: "schedule" }),
    defineField({ name: "timeZone", title: "Time zone", type: "string", group: "schedule", initialValue: "America/New_York", description: "Choose the location whose local time matches the workshop schedule.", options: { list: [
      { title: "New York (Eastern)", value: "America/New_York" },
      { title: "Chicago (Central)", value: "America/Chicago" },
      { title: "Denver (Mountain)", value: "America/Denver" },
      { title: "Los Angeles (Pacific)", value: "America/Los_Angeles" },
      { title: "London", value: "Europe/London" },
      { title: "Universal time (UTC)", value: "UTC" },
    ] }, validation: r => r.custom(value => {
      if (!value) return true;
      try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return "Choose a time zone for this workshop."; }
    }) }),
    defineField({ name: "attendanceNote", title: "Attendance information", type: "string", group: "schedule", description: "For example, whether participants need to attend every session." }),
    defineField({ name: "ticketUrl", title: "Booking page link", type: "url", group: "schedule", description: "The page where visitors can book a place.", validation: r => r.uri({ scheme: ["https", "http"] }) }),
    defineField({ name: "registrationStatus", title: "Booking status", type: "string", group: "schedule", initialValue: "unconfirmed", options: { list: registrationChoices }, validation: r => r.required() }),
    defineField({ name: "featuredOnHomepage", title: "Show on the homepage calendar", type: "boolean", group: "schedule", initialValue: false, description: "Planned dates show as ‘To be confirmed’. Confirm all dates and choose a time zone to appear as an upcoming workshop." }),
    // Retained for imports and provenance; never part of the merchant editing flow.
    defineField({ name: "sourceUrl", type: "url", hidden: true, readOnly: true }),
    defineField({ name: "scheduleNotes", title: "Schedule information for visitors", type: "text", group: "schedule", description: "Shown on the workshop page. Explain any dates that are still being planned." }),
  ],
  validation: r => r.custom(doc => {
    const sessions = doc?.sessions as { dateStatus?: string }[] | undefined;
    if (sessions?.some(s => s.dateStatus === "confirmed") && !doc?.timeZone) return "Choose a time zone before confirming dates.";
    if (doc?.registrationStatus === "open" && (!sessions?.length || sessions.some(s => s.dateStatus !== "confirmed"))) return "Confirm all session dates before opening registration.";
    return true;
  }),
  preview: {
    select: { title: "title", status: "registrationStatus", media: "coverImage" },
    prepare: v => ({ title: v.title, media: v.media, subtitle: registrationChoices.find(choice => choice.value === v.status)?.title || "Not announced yet" }),
  },
});
