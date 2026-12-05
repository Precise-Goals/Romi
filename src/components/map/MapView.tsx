"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ErrorBanner, GlassSkeleton } from "@/components/glass";
import type {
  MetroGraphData,
  MobilityCategory,
  PuneMobilityItem,
} from "@/lib/data/puneData";
import type { OrsIsochroneCollection } from "@/lib/routing/ors";

const PUNE_CENTER: [number, number] = [73.8567, 18.5204];

const OSM_RASTER_FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function categoryColor(category: MobilityCategory, line?: string | null): string {
  if (category === "metro") {
    if (line === "aqua") return "#00A8CC";
    return "#7B2CBF";
  }
  if (category === "rail") return "#1B1464";
  if (category === "bus") return "#FF7A00";
  if (category === "hospital" || category === "clinic" || category === "pharmacy") {
    return "#E53935";
  }
  if (category === "police") return "#1D4ED8";
  if (category === "tourist") return "#D97706";
  if (category === "stay") return "#0D9488";
  return "#52506A";
}

function buildMetroLinesGeoJson(metro: MetroGraphData) {
  const stationMap = new Map(metro.stations.map((s) => [s.id, s]));
  const features = metro.lines.map((line) => ({
    type: "Feature" as const,
    properties: {
      id: line.id,
      name: line.name,
      color: line.color,
    },
    geometry: {
      type: "LineString" as const,
      coordinates: line.stationIds
        .map((id) => stationMap.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((s) => [s.lng, s.lat]),
    },
  }));

  return {
    type: "FeatureCollection" as const,
    features,
  };
}

function buildItemsGeoJson(items: readonly PuneMobilityItem[]) {
  return {
    type: "FeatureCollection" as const,
    features: items.map((item) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [item.lng, item.lat],
      },
      properties: {
        id: item.id,
        name: item.name,
        category: item.category,
        line: item.line ?? "",
        color: categoryColor(item.category, item.line),
      },
    })),
  };
}

export interface MapViewProps {
  items: readonly PuneMobilityItem[];
  metroData: MetroGraphData | null;
  selectedItem: PuneMobilityItem | null;
  isochrone: OrsIsochroneCollection | null;
  userLocation: { lat: number; lng: number } | null;
  onSelectItem: (item: PuneMobilityItem) => void;
}

export function MapView({
  items,
  metroData,
  selectedItem,
  isochrone,
  userLocation,
  onSelectItem,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const itemsRef = useRef<readonly PuneMobilityItem[]>(items);
  const onSelectRef = useRef(onSelectItem);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    itemsRef.current = items;
    onSelectRef.current = onSelectItem;
  }, [items, onSelectItem]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const styleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim();
    let didFallbackStyle = false;
    let hasLoaded = false;
    let map: maplibregl.Map;

    try {
      maplibregl.setWorkerUrl("/workers/maplibre-gl-worker.mjs");
      map = new maplibregl.Map({
        container,
        style: styleUrl || OSM_RASTER_FALLBACK_STYLE,
        center: PUNE_CENTER,
        zoom: 12.2,
        attributionControl: false,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to initialize MapLibre GL.";
      void Promise.resolve().then(() => setMapError(msg));
      return;
    }

    mapRef.current = map;

    map.on("load", () => {
      map.addSource("romi-isochrones", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "romi-isochrones-fill",
        type: "fill",
        source: "romi-isochrones",
        paint: {
          "fill-color": [
            "match",
            ["get", "minutes"],
            5,
            "#16A34A",
            10,
            "#00A8CC",
            15,
            "#FF7A00",
            "#7B2CBF",
          ],
          "fill-opacity": 0.16,
        },
      });
      map.addLayer({
        id: "romi-isochrones-outline",
        type: "line",
        source: "romi-isochrones",
        paint: {
          "line-color": [
            "match",
            ["get", "minutes"],
            5,
            "#16A34A",
            10,
            "#00A8CC",
            15,
            "#FF7A00",
            "#7B2CBF",
          ],
          "line-width": 2,
        },
      });

      map.addSource("romi-metro-lines", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "romi-metro-lines-layer",
        type: "line",
        source: "romi-metro-lines",
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4.5,
          "line-opacity": 0.88,
        },
      });

      map.addSource("romi-items", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "romi-items-circles",
        type: "circle",
        source: "romi-items",
        paint: {
          "circle-radius": [
            "case",
            ["==", ["get", "category"], "metro"],
            7.5,
            6,
          ],
          "circle-color": ["get", "color"],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#FFFFFF",
        },
      });
      map.addLayer({
        id: "romi-items-labels",
        type: "symbol",
        source: "romi-items",
        minzoom: 12.5,
        layout: {
          "text-field": ["get", "name"],
          "text-size": 11,
          "text-offset": [0, 1.25],
          "text-anchor": "top",
          "text-max-width": 10,
        },
        paint: {
          "text-color": "#11101C",
          "text-halo-color": "#FFFFFF",
          "text-halo-width": 1.5,
        },
      });

      map.addSource("romi-user-location", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "romi-user-location-puck",
        type: "circle",
        source: "romi-user-location",
        paint: {
          "circle-radius": 8,
          "circle-color": "#FF7A00",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#FFFFFF",
        },
      });

      map.on("click", "romi-items-circles", (event: maplibregl.MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const clickedId = feature?.properties?.id;
        if (typeof clickedId === "string") {
          const found = itemsRef.current.find((i) => i.id === clickedId);
          if (found) {
            onSelectRef.current(found);
          }
        }
      });

      map.on("mouseenter", "romi-items-circles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "romi-items-circles", () => {
        map.getCanvas().style.cursor = "";
      });

      hasLoaded = true;
      map.resize();
      setMapReady(true);
    });

    map.on("error", (event: maplibregl.ErrorEvent) => {
      if (!hasLoaded && styleUrl && !didFallbackStyle) {
        didFallbackStyle = true;
        map.setStyle(OSM_RASTER_FALLBACK_STYLE);
        return;
      }
      if (!hasLoaded && event?.error) {
        setMapError(event.error.message || "Map tile source error.");
      }
    });

    return () => {
      mapRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryTick]);

  // Sync metro lines
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !metroData) return;
    const source = map.getSource("romi-metro-lines") as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData(buildMetroLinesGeoJson(metroData));
  }, [mapReady, metroData]);

  // Sync visible POIs & stations
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource("romi-items") as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData(buildItemsGeoJson(items));
  }, [mapReady, items]);

  // Sync isochrones
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource("romi-isochrones") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!source) return;
    if (!isochrone) {
      source.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    source.setData({
      type: "FeatureCollection",
      features: isochrone.features.map((f) => ({
        type: "Feature" as const,
        geometry: f.geometry as unknown as maplibregl.GeoJSONSourceSpecification extends never ? never : never,
        properties: f.properties,
      })),
    } as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0]);
  }, [mapReady, isochrone]);

  // Sync user location puck
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource("romi-user-location") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!source) return;
    if (!userLocation) {
      source.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    source.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [userLocation.lng, userLocation.lat],
          },
          properties: {},
        },
      ],
    });
  }, [mapReady, userLocation]);

  // Fly to selected item
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedItem) return;
    map.flyTo({
      center: [selectedItem.lng, selectedItem.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      duration: 650,
    });
  }, [mapReady, selectedItem]);

  return (
    <div className="relative h-dvh-safe w-full overflow-hidden bg-[var(--bg-canvas)]">
      <div
        ref={containerRef}
        aria-label="Pune interactive transit and safety map"
        className="min-h-[420px] h-full w-full"
      />

      {!mapReady && !mapError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="w-full max-w-sm">
            <GlassSkeleton variant="card" lines={3} label="Loading Pune map" />
          </div>
        </div>
      )}

      {mapError && (
        <div className="absolute inset-x-4 top-36 z-30 mx-auto max-w-md">
          <ErrorBanner
            code="MAP_INIT_ERROR"
            message={mapError}
            title="Map failed to load"
            onRetry={() => setRetryTick((t) => t + 1)}
          />
        </div>
      )}
    </div>
  );
}
