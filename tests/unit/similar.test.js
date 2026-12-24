import { it, expect } from "vitest";
import { related } from "../../src/similar";
import { MULTI_DOMAIN_EVENTS as events } from "../../src/data/multiDomainData";
for (const i of [0, 3, 6, 8])
  it("matches category for " + events[i].domain, () => {
    const result = related(events[i], events);
    expect(result[0]?.domain).toBe(events[i].domain);
    expect(result).not.toContain(events[i]);
  });
it("handles a single event", () =>
  expect(related(events[0], [events[0]])).toEqual([]));
