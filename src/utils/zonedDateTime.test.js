import { dateTimeInZone, dateTimeFromZone } from "./zonedDateTime";

it("edits one-time schedules in the selected zone, independently of the browser zone", () => {
    expect(dateTimeInZone("2026-10-21T06:00:00Z", "Asia/Dubai")).toBe(
        "2026-10-21T10:00",
    );
    expect(dateTimeFromZone("2026-10-21T10:00", "Asia/Dubai")).toBe(
        "2026-10-21T06:00:00.000Z",
    );
    expect(dateTimeFromZone("2026-07-01T09:00", "America/New_York")).toBe(
        "2026-07-01T13:00:00.000Z",
    );
    expect(dateTimeFromZone("2026-12-01T09:00", "America/New_York")).toBe(
        "2026-12-01T14:00:00.000Z",
    );
});
