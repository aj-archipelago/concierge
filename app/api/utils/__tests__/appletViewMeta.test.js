/** @jest-environment node */

import { buildAppletViewMeta, readAppletViewMeta } from "../appletViewMeta";

describe("buildAppletViewMeta", () => {
    it("returns null when user or owner is missing", () => {
        expect(buildAppletViewMeta("owner1", null)).toBeNull();
        expect(buildAppletViewMeta(null, { _id: "user1" })).toBeNull();
    });

    it("marks admins as able to copy applets they do not own", () => {
        expect(
            buildAppletViewMeta("owner1", { _id: "admin1", role: "admin" }),
        ).toEqual({
            isOwner: false,
            canAdminCopy: true,
        });
    });

    it("disables admin copy for applets the admin already owns", () => {
        expect(
            buildAppletViewMeta("admin1", { _id: "admin1", role: "admin" }),
        ).toEqual({
            isOwner: true,
            canAdminCopy: false,
        });
    });
});

jest.mock("../shareAccess", () => ({ resolveShareAccess: jest.fn() }));

describe("readAppletViewMeta", () => {
    const { resolveShareAccess } = require("../shareAccess");
    test.each([
        [{ isOwner: true, role: "owner" }, true],
        [{ isOwner: false, role: "editor" }, true],
        [{ isOwner: false, role: "viewer" }, false],
        [{ isOwner: false, canAccess: false, role: null }, false],
    ])(
        "derives edit controls from server share access %j",
        async (access, canEdit) => {
            resolveShareAccess.mockResolvedValue(access);
            const meta = await readAppletViewMeta(
                { _id: "app", owner: "owner" },
                { _id: "user", role: "admin" },
            );
            expect(meta).toEqual({
                isOwner: false,
                canAdminCopy: true,
                canEdit,
            });
        },
    );
    test("does not expose controls to anonymous viewers", async () => {
        resolveShareAccess.mockClear();
        expect(
            await readAppletViewMeta({ _id: "app", owner: "owner" }, null),
        ).toBeNull();
        expect(resolveShareAccess).not.toHaveBeenCalled();
    });
});
