"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorBanner, GlassSkeleton } from "@/components/glass";
import { ExploreSearchBar } from "@/components/map/ExploreSearchBar";
import { MapView } from "@/components/map/MapView";
import { StationSheet } from "@/components/map/StationSheet";
import type {
  MetroGraphData,
  MobilityCategory,
  PuneMobilityItem,
} from "@/lib/data/puneData";
import type { OrsIsochroneCollection } from "@/lib/routing/ors";

const ALL_MOBILITY_CATEGORIES: readonly MobilityCategory[] = [
  "metro",
  "rail",
  "bus",
  "tourist",
  "stay",
  "food",
  "hospital",
  "clinic",
  "pharmacy",
  "police",
  "atm",
  "toilets",
];

const DEFAULT_LAYERS: MobilityCategory[] = [
  "metro",
  "rail",
  "bus",
  "hospital",
  "police",
  "tourist",
];

function ExploreContent() {
  const searchParams = useSearchParams();
  const paramCategory = searchParams.get("category") as MobilityCategory | null;
  const paramStationId = searchParams.get("stationId");
  const paramNearest = searchParams.get("nearest") === "1";

  const [allItems, setAllItems] = useState<PuneMobilityItem[]>([]);
  const [metroData, setMetroData] = useState<MetroGraphData | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<{
    code: string;
    message: string;
  } | null>(null);

  const [activeLayers, setActiveLayers] = useState<Set<MobilityCategory>>(
    () => {
      if (
        paramCategory &&
        (ALL_MOBILITY_CATEGORIES as readonly string[]).includes(paramCategory)
      ) {
        return new Set([paramCategory]);
      }
      return new Set(DEFAULT_LAYERS);
    },
  );

  const [selectedItem, setSelectedItem] = useState<PuneMobilityItem | null>(
    null,
  );
  const [isochrone, setIsochrone] = useState<OrsIsochroneCollection | null>(
    null,
  );
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);

  const loadDataset = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [placesRes, metroRes] = await Promise.all([
        fetch("/api/places?limit=200"),
        fetch("/data/metro.json"),
      ]);

      if (!placesRes.ok) {
        const errBody = await placesRes.json().catch(() => null);
        setDataError(
          errBody?.error ?? {
            code: "PLACES_LOAD_ERROR",
            message: "Unable to load Pune transit & place layers.",
          },
        );
        return;
      }

      const placesJson = (await placesRes.json()) as {
        items?: PuneMobilityItem[];
      };
      setAllItems(placesJson.items ?? []);

      if (metroRes.ok) {
        const metroJson = (await metroRes.json()) as MetroGraphData;
        setMetroData(metroJson);
      }
    } catch {
      setDataError({
        code: "NETWORK_ERROR",
        message: "Could not load Pune map data. Check your connection.",
      });
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadDataset());
  }, [loadDataset]);

  const handleLocateMe = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 },
    );
  }, []);

  // Handle deep links (?stationId=... or ?category=...&nearest=1)
  useEffect(() => {
    if (allItems.length === 0) return;

    if (paramStationId) {
      const match = allItems.find(
        (i) => i.id === paramStationId || i.metroId === paramStationId,
      );
      if (match) {
        void Promise.resolve().then(() => setSelectedItem(match));
        return;
      }
    }

    if (paramNearest && paramCategory) {
      const origin = userLocation ?? { lat: 18.5204, lng: 73.8567 };
      fetch(
        `/api/places?categories=${encodeURIComponent(paramCategory)}&lat=${origin.lat}&lng=${origin.lng}&limit=1`,
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const first = data?.items?.[0] as PuneMobilityItem | undefined;
          if (first) {
            setSelectedItem(first);
          }
        })
        .catch(() => {
          // Ignore deep-link failure
        });
    }
  }, [allItems, paramStationId, paramNearest, paramCategory, userLocation]);

  const visibleItems = useMemo(
    () => allItems.filter((item) => activeLayers.has(item.category)),
    [allItems, activeLayers],
  );

  const handleToggleLayer = useCallback((category: MobilityCategory) => {
    setActiveLayers((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  }, []);

  const handleSelectItem = useCallback((item: PuneMobilityItem) => {
    setIsochrone(null);
    setSelectedItem(item);
    setActiveLayers((prev) => {
      if (prev.has(item.category)) return prev;
      const next = new Set(prev);
      next.add(item.category);
      return next;
    });
  }, []);

  return (
    <div className="relative h-dvh-safe w-full overflow-hidden">
      <ExploreSearchBar
        items={allItems}
        activeLayers={activeLayers}
        onToggleLayer={handleToggleLayer}
        onSelectItem={handleSelectItem}
        onLocateMe={handleLocateMe}
        locating={locating}
      />

      {dataError && (
        <div className="fixed inset-x-4 top-36 z-30 mx-auto max-w-md animate-romi-fade-up">
          <ErrorBanner
            code={dataError.code}
            message={dataError.message}
            title="Pune data unavailable"
            onRetry={loadDataset}
          />
        </div>
      )}

      <MapView
        items={loadingData ? [] : visibleItems}
        metroData={metroData}
        selectedItem={selectedItem}
        isochrone={isochrone}
        userLocation={userLocation}
        onSelectItem={handleSelectItem}
      />

      <StationSheet
        item={selectedItem}
        onClose={() => {
          setSelectedItem(null);
          setIsochrone(null);
        }}
        isochroneActive={Boolean(isochrone)}
        onIsochroneChange={setIsochrone}
      />
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh-safe items-center justify-center p-6">
          <div className="w-full max-w-sm rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm">
            <GlassSkeleton variant="card" lines={3} label="Loading Explore map" />
          </div>
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
