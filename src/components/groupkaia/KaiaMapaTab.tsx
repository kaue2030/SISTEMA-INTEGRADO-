import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Instagram,
  Map as MapIcon,
  MapPin,
  Phone,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  KAIA_STATUS_LABELS,
  KaiaProspectLead,
  KaiaProspectStatus,
} from '../../core/groupKaiaEngine';
import { MADRID_ZONE_ANCHORS, STATUS_ACCENT } from './kaiaHelpers';

type TileLayerKind = 'google' | 'satelite' | 'oscuro';

interface KaiaMapaTabProps {
  leads: KaiaProspectLead[];
  selectedLeadId: string | null;
  onSelectLead: (leadId: string | null) => void;
  onUpdateLeadStatus: (leadId: string, status: KaiaProspectStatus) => Promise<void>;
  onCreateQuoteFromLead: (lead: KaiaProspectLead) => void;
}

const TILE_URLS: Record<TileLayerKind, { primary: string; fallback: string; maxZoom: number }> = {
  google: {
    primary: 'https://mt0.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=es&apistyle=s.t:2|p.v:off,s.t:4|p.v:off',
    fallback: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 20,
  },
  satelite: {
    primary: 'https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=es',
    fallback: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 19,
  },
  oscuro: {
    primary: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    fallback: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
  },
};

export function KaiaMapaTab({
  leads,
  selectedLeadId,
  onSelectLead,
  onUpdateLeadStatus,
  onCreateQuoteFromLead,
}: KaiaMapaTabProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const [tileKind, setTileKind] = useState<TileLayerKind>('google');
  const [searchText, setSearchText] = useState('');
  const [zoneJump, setZoneJump] = useState('Toda la Comunidad');
  const [zonaFilter, setZonaFilter] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'' | 'A' | 'B'>('');
  const [statusFilter, setStatusFilter] = useState<'' | KaiaProspectStatus>('');
  const [gpsMode, setGpsMode] = useState(false);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [savingStatusId, setSavingStatusId] = useState<string | null>(null);
  const [embeddedMapLead, setEmbeddedMapLead] = useState<KaiaProspectLead | null>(null);

  const zonas = useMemo(() => {
    return Array.from(new Set(leads.map((l) => l.zona).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'es')
    );
  }, [leads]);

  const sectores = useMemo(() => {
    return Array.from(new Set(leads.map((l) => l.sector_corto || l.sector).filter(Boolean))).sort(
      (a, b) => a.localeCompare(b, 'es')
    );
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return leads.filter((lead) => {
      if (zonaFilter && lead.zona !== zonaFilter) return false;
      if (sectorFilter && (lead.sector_corto || lead.sector) !== sectorFilter) return false;
      if (priorityFilter && lead.prioridad !== priorityFilter) return false;
      if (statusFilter && lead.estado !== statusFilter) return false;
      if (q) {
        const hay = `${lead.nombre} ${lead.zona} ${lead.area} ${lead.sector} ${lead.direccion}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, searchText, zonaFilter, sectorFilter, priorityFilter, statusFilter]);

  const selectedLead = useMemo(() => {
    if (!selectedLeadId) return null;
    return leads.find((l) => l.id === selectedLeadId) || null;
  }, [leads, selectedLeadId]);

  const visibleListLeads = useMemo(() => filteredLeads.slice(0, 150), [filteredLeads]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [40.39, -3.7],
      zoom: 11,
      zoomControl: true,
      attributionControl: false,
    });

    const markersGroup = L.layerGroup().addTo(map);
    const userGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersGroup;
    userLayerRef.current = userGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Update Tile Layer with graceful fallback on sandbox/blocked tile hosts
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = TILE_URLS[tileKind];
    let switchedToFallback = false;
    const layer = L.tileLayer(cfg.primary, { maxZoom: cfg.maxZoom });
    layer.on('tileerror', () => {
      if (!switchedToFallback) {
        switchedToFallback = true;
        layer.setUrl(cfg.fallback);
      }
    });
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [tileKind]);

  // Handle manual map pin click when GPS pin mode is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (ev: L.LeafletMouseEvent) => {
      if (!gpsMode) return;
      setUserPos({ lat: ev.latlng.lat, lng: ev.latlng.lng });
      setGpsMode(false);
      setGpsMessage('Ubicación manual fijada en el mapa.');
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [gpsMode]);

  // Render filtered lead markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const lead of filteredLeads) {
      if (!Number.isFinite(lead.lat) || !Number.isFinite(lead.lng)) continue;
      const isSelected = lead.id === selectedLeadId;
      const accent = STATUS_ACCENT[lead.estado];
      const baseColor =
        lead.estado === 'sin_contactar'
          ? lead.prioridad === 'A'
            ? '#000000'
            : '#787882'
          : accent.dot;

      const marker = L.circleMarker([lead.lat, lead.lng], {
        radius: isSelected ? 9 : lead.prioridad === 'A' ? 6 : 5,
        color: isSelected ? '#000000' : '#FFFFFF',
        weight: isSelected ? 2.5 : 1.4,
        fillColor: baseColor,
        fillOpacity: lead.estado === 'descartado' ? 0.35 : 0.92,
      });

      marker.bindTooltip(`${lead.nombre} (${lead.zona})`, {
        direction: 'top',
        offset: [0, -6],
      });

      marker.on('click', () => {
        onSelectLead(lead.id);
      });

      marker.addTo(layer);
    }
  }, [filteredLeads, selectedLeadId, onSelectLead]);

  // Center map gently when selecting a lead
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedLead) return;
    if (Number.isFinite(selectedLead.lat) && Number.isFinite(selectedLead.lng)) {
      map.setView([selectedLead.lat, selectedLead.lng], Math.max(map.getZoom(), 15), {
        animate: true,
      });
    }
  }, [selectedLead]);

  // Render user GPS marker
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!userPos) return;

    L.circleMarker([userPos.lat, userPos.lng], {
      radius: 10,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#2563EB',
      fillOpacity: 1,
    })
      .bindTooltip('Tu ubicación', { direction: 'top' })
      .addTo(layer);
  }, [userPos]);

  const handleZoneJumpChange = (label: string) => {
    setZoneJump(label);
    const anchor = MADRID_ZONE_ANCHORS.find((a) => a.label === label);
    if (anchor && mapRef.current) {
      mapRef.current.setView([anchor.lat, anchor.lng], anchor.zoom, { animate: true });
    }
  };

  const handleLocateMe = () => {
    setGpsMessage(null);
    if (!navigator.geolocation) {
      setGpsMode(true);
      setGpsMessage('Geolocalización no disponible. Haz clic en el mapa para fijar tu punto.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(next);
        setGpsMode(false);
        setGpsMessage('Ubicación GPS actualizada.');
        mapRef.current?.setView([next.lat, next.lng], 15, { animate: true });
      },
      () => {
        setGpsMode(true);
        setGpsMessage('GPS bloqueado o sin permiso. Haz clic en el mapa para fijar tu punto manual.');
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleStatusChange = async (leadId: string, nextStatus: KaiaProspectStatus) => {
    setSavingStatusId(leadId);
    try {
      await onUpdateLeadStatus(leadId, nextStatus);
    } finally {
      setSavingStatusId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Top Filters Bar */}
      <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8C8C96]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar local, calle, zona o sector..."
              aria-label="Buscar negocio"
              className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] py-2 pr-3 pl-9 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <select
            aria-label="Saltar a distrito o municipio"
            value={zoneJump}
            onChange={(e) => handleZoneJumpChange(e.target.value)}
            className="min-w-0 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none lg:col-span-2"
          >
            {MADRID_ZONE_ANCHORS.map((z) => (
              <option key={z.label} value={z.label}>
                {z.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por zona"
            value={zonaFilter}
            onChange={(e) => setZonaFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none lg:col-span-2"
          >
            <option value="">Todas las zonas ({zonas.length})</option>
            {zonas.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="min-w-0 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none lg:col-span-2"
          >
            <option value="">Todos los sectores</option>
            {sectores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2 lg:col-span-3">
            <select
              aria-label="Filtrar por prioridad"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as '' | 'A' | 'B')}
              className="min-w-0 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            >
              <option value="">Prioridad A/B</option>
              <option value="A">Prioridad A</option>
              <option value="B">Prioridad B</option>
            </select>

            <select
              aria-label="Filtrar por estado"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as '' | KaiaProspectStatus)}
              className="min-w-0 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            >
              <option value="">Estados</option>
              {(Object.keys(KAIA_STATUS_LABELS) as KaiaProspectStatus[]).map((st) => (
                <option key={st} value={st}>
                  {KAIA_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Map Controls Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6EC] pt-3 text-[12px]">
          <div className="flex flex-wrap items-center gap-3 tabular-nums text-[#52525A]">
            <span>
              Mostrando <strong className="text-[#08080A]">{filteredLeads.length}</strong> de{' '}
              {leads.length} negocios
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#000000]" /> Prioridad A
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#787882]" /> Prioridad B
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['google', 'satelite', 'oscuro'] as TileLayerKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setTileKind(kind)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  tileKind === kind
                    ? 'border-[#000000] bg-[#000000] text-white'
                    : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:text-[#08080A]'
                }`}
              >
                {kind === 'google' ? 'Mapa' : kind === 'satelite' ? 'Satélite' : 'OSM'}
              </button>
            ))}

            <button
              type="button"
              onClick={handleLocateMe}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1 text-[11.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#000000]" />
              <span>Mi ubicación</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGpsMode((v) => !v);
                setGpsMessage((prev) =>
                  !gpsMode ? 'Haz clic en cualquier punto del mapa para fijar tu posición.' : prev
                );
              }}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap ${
                gpsMode
                  ? 'border-[#000000] bg-[#000000] text-white'
                  : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:text-[#08080A]'
              }`}
            >
              Fijar pin manual
            </button>
          </div>
        </div>

        {gpsMessage && (
          <div className="mt-2 rounded-xl border border-[#D4D4DA] bg-[#DCDCE0] px-3 py-1.5 text-[12px] font-medium text-[#08080A]">
            {gpsMessage}
          </div>
        )}
      </div>

      {/* Main Map + List + Detail Grid */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Interactive Map */}
        <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] shadow-[0_1px_2px_rgba(0,0,0,0.03)] xl:col-span-7">
          <div
            ref={mapContainerRef}
            className="h-[360px] w-full sm:h-[480px] xl:h-[600px]"
            aria-label="Mapa interactivo de prospección en Madrid"
          />
        </div>

        {/* Right Column: Lead Detail (when selected) + Synced List */}
        <div className="flex flex-col gap-3 xl:col-span-5">
          {selectedLead && (
            <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                        selectedLead.prioridad === 'A'
                          ? 'bg-[#000000] text-white'
                          : 'bg-[#DCDCE0] text-[#08080A]'
                      }`}
                    >
                      Prioridad {selectedLead.prioridad}
                    </span>
                    <span className="text-[11.5px] text-[#8C8C96]">
                      {selectedLead.id} · {selectedLead.zona}
                    </span>
                  </div>
                  <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#08080A]">
                    {selectedLead.nombre}
                  </h2>
                  <p className="text-[12.5px] text-[#52525A]">
                    {selectedLead.sector}
                    {selectedLead.area ? ` · ${selectedLead.area}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectLead(null)}
                  aria-label="Cerrar ficha de negocio"
                  className="rounded-lg p-1 text-[#8C8C96] hover:bg-[#FAFAFC] hover:text-[#08080A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Persisted Status Selector */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  htmlFor="kaia-lead-status"
                  className="text-[12px] font-medium text-[#52525A]"
                >
                  Estado comercial:
                </label>
                <select
                  id="kaia-lead-status"
                  value={selectedLead.estado}
                  disabled={savingStatusId === selectedLead.id}
                  onChange={(e) =>
                    void handleStatusChange(
                      selectedLead.id,
                      e.target.value as KaiaProspectStatus
                    )
                  }
                  className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] font-medium text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
                >
                  {(Object.keys(KAIA_STATUS_LABELS) as KaiaProspectStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {KAIA_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
                {savingStatusId === selectedLead.id && (
                  <span className="text-[11.5px] text-[#8C8C96]">Guardando...</span>
                )}
              </div>

              {/* Contact & Web Info */}
              <div className="mt-3 space-y-2 border-t border-[#E6E6EC] pt-3 text-[12.5px]">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[#52525A]">{selectedLead.direccion || 'Sin dirección'}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEmbeddedMapLead(selectedLead)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#08080A] hover:underline"
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      <span>Ver zona</span>
                    </button>
                    {selectedLead.maps && (
                      <a
                        href={selectedLead.maps}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] text-[#8C8C96] hover:text-[#08080A]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Maps</span>
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  {selectedLead.telefono && (
                    <a
                      href={`tel:${selectedLead.telefono.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 font-medium tabular-nums text-[#08080A] hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{selectedLead.telefono}</span>
                    </a>
                  )}

                  {selectedLead.instagram && (
                    <a
                      href={`https://instagram.com/${selectedLead.instagram.replace(/^@/, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#08080A] hover:underline"
                    >
                      <Instagram className="h-3.5 w-3.5" />
                      <span>@{selectedLead.instagram.replace(/^@/, '')}</span>
                    </a>
                  )}

                  {selectedLead.resenas && (
                    <span className="inline-flex items-center gap-1 font-medium tabular-nums text-[#08080A]">
                      <Star className="h-3.5 w-3.5 fill-current text-[#000000]" />
                      <span>
                        {selectedLead.resenas.puntuacion.toFixed(1)}
                        {selectedLead.resenas.total !== null
                          ? ` (${selectedLead.resenas.total})`
                          : ''}
                      </span>
                    </span>
                  )}
                </div>

                {selectedLead.web_detalle && (
                  <div className="text-[12px] text-[#52525A]">
                    <strong className="text-[#08080A]">Web:</strong> {selectedLead.web_detalle}
                  </div>
                )}

                {selectedLead.observacion && (
                  <div className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12px] text-[#08080A]">
                    <div className="text-[11px] font-semibold uppercase text-[#8C8C96]">
                      Necesidad a validar
                    </div>
                    <div className="mt-0.5">{selectedLead.observacion}</div>
                  </div>
                )}

                {selectedLead.pregunta && (
                  <div className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[12px] text-[#08080A]">
                    <div className="text-[11px] font-semibold uppercase text-[#8C8C96]">
                      Pregunta de diagnóstico
                    </div>
                    <div className="mt-0.5 italic">“{selectedLead.pregunta}”</div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCreateQuoteFromLead(selectedLead)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
                >
                  <span>Crear presupuesto</span>
                </button>
              </div>
            </div>
          )}

          {/* Synced Scrollable Business List */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between border-b border-[#E6E6EC] bg-[#FAFAFC] px-4 py-3 text-[12px] font-medium text-[#52525A]">
              <span>
                Lista ({visibleListLeads.length} de {filteredLeads.length})
              </span>
              {filteredLeads.length > 150 && (
                <span className="text-[11px] text-[#8C8C96]">Usa filtros para acotar</span>
              )}
            </div>

            <div className="max-h-[420px] divide-y divide-[#E6E6EC] overflow-y-auto">
              {visibleListLeads.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-[#8C8C96]">
                  No hay negocios que coincidan con los filtros actuales.
                </div>
              ) : (
                visibleListLeads.map((lead) => {
                  const selected = lead.id === selectedLeadId;
                  const accent = STATUS_ACCENT[lead.estado];
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => onSelectLead(lead.id)}
                      className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        selected ? 'bg-[#000000] text-white' : 'hover:bg-[#FAFAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              selected
                                ? 'bg-white text-[#000000]'
                                : lead.prioridad === 'A'
                                  ? 'bg-[#000000] text-white'
                                  : 'bg-[#DCDCE0] text-[#08080A]'
                            }`}
                          >
                            {lead.prioridad}
                          </span>
                          <span
                            className={`truncate text-[13.5px] font-medium ${
                              selected ? 'text-white' : 'text-[#08080A]'
                            }`}
                          >
                            {lead.nombre}
                          </span>
                        </div>
                        <div
                          className={`mt-1 truncate text-[12px] ${
                            selected ? 'text-[#A1A1AA]' : 'text-[#8C8C96]'
                          }`}
                        >
                          {lead.zona} · {lead.sector_corto || lead.sector}
                          {lead.telefono ? ` · ${lead.telefono}` : ''}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                          selected
                            ? 'border-white/25 bg-white/10 text-white'
                            : `${accent.bg} ${accent.border} ${accent.text}`
                        }`}
                      >
                        {KAIA_STATUS_LABELS[lead.estado]}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Embedded Map Preview Modal inside Central GroupKaia */}
      {embeddedMapLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ubicación de ${embeddedMapLead.nombre}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEmbeddedMapLead(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6E6EC] px-5 py-3.5">
              <div>
                <h3 className="text-[15px] font-semibold text-[#08080A]">
                  {embeddedMapLead.nombre}
                </h3>
                <p className="text-[12px] text-[#8C8C96]">{embeddedMapLead.direccion}</p>
              </div>
              <button
                type="button"
                onClick={() => setEmbeddedMapLead(null)}
                aria-label="Cerrar mapa"
                className="rounded-lg p-1.5 text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              <iframe
                title={`Mapa de ${embeddedMapLead.nombre}`}
                className="h-80 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC]"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${embeddedMapLead.lng - 0.006}%2C${embeddedMapLead.lat - 0.004}%2C${embeddedMapLead.lng + 0.006}%2C${embeddedMapLead.lat + 0.004}&layer=mapnik&marker=${embeddedMapLead.lat}%2C${embeddedMapLead.lng}`}
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#8C8C96]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <MapPin className="h-3.5 w-3.5 text-[#000000]" />
                  {embeddedMapLead.lat.toFixed(5)}, {embeddedMapLead.lng.toFixed(5)}
                </span>
                {embeddedMapLead.maps && (
                  <a
                    href={embeddedMapLead.maps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-[#08080A] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Abrir ficha en Google Maps</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
