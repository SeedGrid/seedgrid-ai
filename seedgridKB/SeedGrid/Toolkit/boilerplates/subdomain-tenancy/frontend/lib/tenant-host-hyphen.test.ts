import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TenantHostError, resolveTenantHost } from "./tenant-host";

// P194.F1.T12: o Host nunca e' "limpo" (senao um tenant teria dois hosts); o trim fica so onde a pessoa digita.
describe("resolveTenantHost: hifen nas pontas do rotulo", () => {
  const original = process.env.SEEDGRID_TENANCY_DOMAIN;
  beforeEach(() => {
    process.env.SEEDGRID_TENANCY_DOMAIN = "seedgrid.test";
  });
  afterEach(() => {
    if (original === undefined) delete process.env.SEEDGRID_TENANCY_DOMAIN;
    else process.env.SEEDGRID_TENANCY_DOMAIN = original;
  });

  it("recusa hifen no comeco ou no fim", () => {
    for (const host of ["-abcde.seedgrid.test", "abcde-.seedgrid.test", "-abcde-.seedgrid.test", "--abcde-.seedgrid.test"]) {
      expect(() => resolveTenantHost(host), host).toThrow(TenantHostError);
    }
  });

  it("aceita hifen no meio (regra do Display: sem checagem de -- nas posicoes 3-4 no Host)", () => {
    for (const host of ["ab-cde.seedgrid.test", "a--bcde.seedgrid.test", "ab--cde.seedgrid.test"]) {
      expect(resolveTenantHost(host)).toBe(host);
    }
  });
});
