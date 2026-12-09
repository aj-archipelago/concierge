export const googleDriveAppPath = (path) =>
    `${(process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "")}${path}`;
