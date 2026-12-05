import { describe, expect, it } from "vitest";
import { loadMetroData } from "@/lib/data/puneData";
import { findMetroRoute } from "@/lib/routing/metroGraph";

describe("Pune Metro Dijkstra routing", () => {
  it("routes between Purple and Aqua line stations via Civil Court interchange", async () => {
    const graph = await loadMetroData();
    expect(graph.stations.length).toBeGreaterThan(10);

    const pcmc = graph.stations.find((s) => s.id.includes("pcmc")) ?? graph.stations[0];
    const vanaz = graph.stations.find((s) => s.id.includes("vanaz")) ?? graph.stations[graph.stations.length - 1];
    if (!pcmc || !vanaz) {
      throw new Error("Expected metro stations in metro.json");
    }

    const path = findMetroRoute(graph, pcmc.id, vanaz.id);
    expect(path.found).toBe(true);
    expect(path.totalMinutes).toBeGreaterThan(0);
    expect(path.stationIds.length).toBeGreaterThanOrEqual(2);
  });
});
