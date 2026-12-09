import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

dayjs.extend(utc);
dayjs.extend(timezone);

export function dateTimeInZone(instant, zone = "UTC") {
    return instant ? dayjs(instant).tz(zone).format("YYYY-MM-DDTHH:mm") : "";
}

export function dateTimeFromZone(value, zone = "UTC") {
    return value ? dayjs.tz(value, zone).toISOString() : null;
}
