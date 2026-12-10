import { describe, expect, it } from "vitest";
import { appleAppSiteAssociation, assetLinks } from "./app-links";

describe("association du site et des applis", () => {
  it("déclare les deux applis iOS pour les identifiants uniquement", () => {
    expect(appleAppSiteAssociation()).toEqual({
      webcredentials: { apps: ["X6FP9HU9G9.com.evolyfoot.coach", "X6FP9HU9G9.com.evolyfoot.player"] },
    });
  });

  it("déclare les deux applis Android avec une empreinte SHA-256 valide", () => {
    const links = assetLinks();
    expect(links.map((link) => link.target.package_name)).toEqual(["com.evolyfoot.coach", "com.evolyfoot.player"]);
    for (const link of links) {
      expect(link.relation).toEqual(["delegate_permission/common.get_login_creds"]);
      expect(link.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    }
  });
});
