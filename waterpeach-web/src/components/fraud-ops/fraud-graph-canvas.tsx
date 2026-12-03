"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { fmt, ringPatternLabel } from "@/app/(workspace)/workspace-utils";
import type {
  FraudGraphEdge,
  FraudGraphNode,
  FraudGraphResponse,
  FraudGraphRing,
} from "@/types/api";

type NodeType = FraudGraphNode["node_type"];
type RingPatternFilter = "all" | FraudGraphRing["pattern"];

const NODE_TYPE_META: Record<
  NodeType,
  { label: string; color: string; short: string }
> = {
  sender: { label: "Người gửi", color: "#2563eb", short: "KH" },
  recipient: { label: "Tài khoản nhận", color: "#0d9488", short: "STK" },
  device: { label: "Thiết bị", color: "#d97706", short: "TB" },
  ip: { label: "Địa chỉ IP", color: "#7c3aed", short: "IP" },
};

const VIEW_WIDTH = 880;
const VIEW_HEIGHT = 480;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 3.2;
const RINGS_PAGE_SIZE = 4;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(3))));
}

function formatGraphTransform(zoom: number, panX: number, panY: number): string {
  return `translate(${VIEW_WIDTH / 2}, ${VIEW_HEIGHT / 2}) scale(${zoom}) translate(${panX - VIEW_WIDTH / 2}, ${panY - VIEW_HEIGHT / 2})`;
}

function edgeTypeLabel(edgeType: FraudGraphEdge["edge_type"]): string {
  switch (edgeType) {
    case "TRANSFERRED_TO":
      return "Chuyển tiền tới";
    case "USED_DEVICE":
      return "Dùng chung thiết bị";
    case "USED_IP":
      return "Truy cập từ IP";
  }
}

type PositionedNode = {
  node: FraudGraphNode;
  x: number;
  y: number;
  radius: number;
  isHub: boolean;
};

export function FraudGraphCanvas({
  graph,
  loading,
  error,
  windowHours,
  focusNodeId,
  onWindowHoursChange,
  onFocusNodeChange,
  onRetry,
}: {
  graph: FraudGraphResponse | null;
  loading: boolean;
  error: string;
  windowHours: number;
  focusNodeId: string | null;
  onWindowHoursChange: (hours: number) => void;
  onFocusNodeChange: (nodeId: string | null) => void;
  onRetry: () => void;
}) {
  const [lowDetail, setLowDetail] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const transformRef = useRef<{ zoom: number; panX: number; panY: number }>({
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  const rafRef = useRef<number | null>(null);
  const groupRef = useRef<SVGGElement | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const [fullscreen, setFullscreen] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [nodeSearch, setNodeSearch] = useState("");
  const [ringPatternFilter, setRingPatternFilter] =
    useState<RingPatternFilter>("all");
  const [ringsPage, setRingsPage] = useState(1);
  const [enabledTypes, setEnabledTypes] = useState<Record<NodeType, boolean>>({
    sender: true,
    recipient: true,
    device: true,
    ip: true,
  });

  const applyTransformNow = useCallback(() => {
    rafRef.current = null;
    const { zoom, panX, panY } = transformRef.current;
    if (groupRef.current) {
      groupRef.current.setAttribute(
        "transform",
        formatGraphTransform(zoom, panX, panY),
      );
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(zoom * 100)}%`;
    }
    const nextLow = zoom < 0.75;
    setLowDetail((prev) => (prev === nextLow ? prev : nextLow));
  }, []);

  const scheduleTransform = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(applyTransformNow);
  }, [applyTransformNow]);

  const resetViewport = useCallback(() => {
    transformRef.current = { zoom: 1, panX: 0, panY: 0 };
    scheduleTransform();
  }, [scheduleTransform]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen]);

  // Attach native non-passive wheel listener so scrolling inside the graph never scrolls the page.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleNativeWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const prev = transformRef.current;
      const factor = event.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = clampZoom(prev.zoom * factor);
      if (nextZoom === prev.zoom) return;

      const svg = svgRef.current;
      if (svg) {
        const rect = svg.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const sx = ((event.clientX - rect.left) / rect.width) * VIEW_WIDTH;
          const sy = ((event.clientY - rect.top) / rect.height) * VIEW_HEIGHT;
          const worldX = (sx - VIEW_WIDTH / 2) / prev.zoom + VIEW_WIDTH / 2 - prev.panX;
          const worldY = (sy - VIEW_HEIGHT / 2) / prev.zoom + VIEW_HEIGHT / 2 - prev.panY;
          const nextPanX = VIEW_WIDTH / 2 - worldX + (sx - VIEW_WIDTH / 2) / nextZoom;
          const nextPanY = VIEW_HEIGHT / 2 - worldY + (sy - VIEW_HEIGHT / 2) / nextZoom;
          transformRef.current = { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
          scheduleTransform();
          return;
        }
      }

      transformRef.current = { ...prev, zoom: nextZoom };
      scheduleTransform();
    };

    viewport.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleNativeWheel);
  }, [fullscreen, graph, scheduleTransform]);

  const hubIds = useMemo(
    () => new Set((graph?.suspect_rings ?? []).map((ring) => ring.hub_node_id)),
    [graph],
  );

  const filteredRings = useMemo(() => {
    const all = graph?.suspect_rings ?? [];
    if (ringPatternFilter === "all") return all;
    return all.filter((r) => r.pattern === ringPatternFilter);
  }, [graph?.suspect_rings, ringPatternFilter]);

  const totalRingPages = Math.max(
    1,
    Math.ceil(filteredRings.length / RINGS_PAGE_SIZE),
  );
  const safeRingPage = Math.min(ringsPage, totalRingPages);
  const paginatedRings = useMemo(() => {
    const start = (safeRingPage - 1) * RINGS_PAGE_SIZE;
    return filteredRings.slice(start, start + RINGS_PAGE_SIZE);
  }, [filteredRings, safeRingPage]);

  const { visibleNodes, visibleEdges, positions } = useMemo(() => {
    if (!graph) {
      return {
        visibleNodes: [] as FraudGraphNode[],
        visibleEdges: [] as FraudGraphEdge[],
        positions: new Map<string, PositionedNode>(),
      };
    }

    const typeFiltered = graph.nodes.filter((n) => enabledTypes[n.node_type]);
    const searchLower = nodeSearch.trim().toLowerCase();
    let activeNodes = typeFiltered;

    if (searchLower) {
      const directHits = new Set(
        typeFiltered
          .filter(
            (n) =>
              n.label.toLowerCase().includes(searchLower) ||
              n.id.toLowerCase().includes(searchLower),
          )
          .map((n) => n.id),
      );
      const neighborHits = new Set(directHits);
      for (const edge of graph.edges) {
        if (directHits.has(edge.source)) neighborHits.add(edge.target);
        if (directHits.has(edge.target)) neighborHits.add(edge.source);
      }
      activeNodes = typeFiltered.filter((n) => neighborHits.has(n.id));
    }

    const activeIds = new Set(activeNodes.map((n) => n.id));
    const activeEdges = graph.edges.filter(
      (e) => activeIds.has(e.source) && activeIds.has(e.target),
    );

    const posMap = new Map<string, PositionedNode>();
    const cx = VIEW_WIDTH / 2;
    const cy = VIEW_HEIGHT / 2;

    if (focusNodeId && activeIds.has(focusNodeId)) {
      const centerNode = activeNodes.find((n) => n.id === focusNodeId);
      if (centerNode) {
        posMap.set(centerNode.id, {
          node: centerNode,
          x: cx,
          y: cy,
          radius: 17,
          isHub: true,
        });
      }
      const neighbors = activeNodes.filter((n) => n.id !== focusNodeId);
      const innerRing = neighbors.filter(
        (n) => n.node_type === "device" || n.node_type === "ip" || n.blacklisted,
      );
      const outerRing = neighbors.filter((n) => !innerRing.includes(n));

      const placeRing = (
        items: FraudGraphNode[],
        rx: number,
        ry: number,
        offsetRad: number,
      ) => {
        items.forEach((n, idx) => {
          const angle =
            (idx / Math.max(1, items.length)) * Math.PI * 2 + offsetRad;
          posMap.set(n.id, {
            node: n,
            x: cx + Math.cos(angle) * rx,
            y: cy + Math.sin(angle) * ry,
            radius: n.blacklisted
              ? 13
              : Math.min(13, 8 + Math.floor(n.degree / 2)),
            isHub: hubIds.has(n.id),
          });
        });
      };

      if (innerRing.length > 0 && outerRing.length > 0) {
        placeRing(innerRing, 155, 110, -Math.PI / 2);
        placeRing(outerRing, 325, 188, -Math.PI / 3);
      } else {
        placeRing(neighbors, 270, 175, -Math.PI / 2);
      }
    } else {
      const hubs = activeNodes.filter(
        (n) => hubIds.has(n.id) || n.blacklisted || n.risk_level === "CRITICAL",
      );
      const regular = activeNodes.filter((n) => !hubs.includes(n));

      if (hubs.length > 0 && regular.length > 0) {
        hubs.forEach((n, idx) => {
          const angle = (idx / hubs.length) * Math.PI * 2 - Math.PI / 2;
          const rx = hubs.length === 1 ? 0 : 120;
          const ry = hubs.length === 1 ? 0 : 74;
          posMap.set(n.id, {
            node: n,
            x: cx + Math.cos(angle) * rx,
            y: cy + Math.sin(angle) * ry,
            radius: n.blacklisted ? 15 : 13,
            isHub: true,
          });
        });

        const midCount = Math.min(regular.length, 16);
        const midNodes = regular.slice(0, midCount);
        const outerNodes = regular.slice(midCount);

        midNodes.forEach((n, idx) => {
          const angle = (idx / midNodes.length) * Math.PI * 2 - Math.PI / 4;
          posMap.set(n.id, {
            node: n,
            x: cx + Math.cos(angle) * 265,
            y: cy + Math.sin(angle) * 145,
            radius: Math.min(12, 8 + Math.floor(n.degree / 2)),
            isHub: false,
          });
        });

        outerNodes.forEach((n, idx) => {
          const angle = (idx / Math.max(1, outerNodes.length)) * Math.PI * 2;
          posMap.set(n.id, {
            node: n,
            x: cx + Math.cos(angle) * 375,
            y: cy + Math.sin(angle) * 202,
            radius: Math.min(11, 7.5 + Math.floor(n.degree / 3)),
            isHub: false,
          });
        });
      } else {
        activeNodes.forEach((n, idx) => {
          const angle =
            (idx / Math.max(1, activeNodes.length)) * Math.PI * 2 - Math.PI / 2;
          const ringScale = idx % 2 === 0 ? 1 : 0.62;
          posMap.set(n.id, {
            node: n,
            x: cx + Math.cos(angle) * 305 * ringScale,
            y: cy + Math.sin(angle) * 180 * ringScale,
            radius: n.blacklisted ? 14 : 10,
            isHub: hubIds.has(n.id),
          });
        });
      }
    }

    return {
      visibleNodes: activeNodes,
      visibleEdges: activeEdges,
      positions: posMap,
    };
  }, [enabledTypes, focusNodeId, graph, hubIds, nodeSearch]);

  const activeSelectedNode = useMemo(() => {
    const targetId = selectedNodeId ?? focusNodeId;
    if (!targetId) return null;
    return visibleNodes.find((n) => n.id === targetId) ?? null;
  }, [focusNodeId, selectedNodeId, visibleNodes]);

  const connectedEdges = useMemo(() => {
    if (!activeSelectedNode) return [];
    return visibleEdges.filter(
      (e) =>
        e.source === activeSelectedNode.id || e.target === activeSelectedNode.id,
    );
  }, [activeSelectedNode, visibleEdges]);

  const nodeById = useMemo(
    () => new Map(visibleNodes.map((n) => [n.id, n])),
    [visibleNodes],
  );

  function stepZoom(factor: number) {
    const prev = transformRef.current;
    transformRef.current = { ...prev, zoom: clampZoom(prev.zoom * factor) };
    scheduleTransform();
  }

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      panX: transformRef.current.panX,
      panY: transformRef.current.panY,
    };
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const drag = dragStartRef.current;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxPx = event.clientX - drag.pointerX;
    const dyPx = event.clientY - drag.pointerY;
    const { zoom } = transformRef.current;
    const scaleX = VIEW_WIDTH / rect.width / zoom;
    const scaleY = VIEW_HEIGHT / rect.height / zoom;
    transformRef.current = {
      zoom,
      panX: drag.panX + dxPx * scaleX,
      panY: drag.panY + dyPx * scaleY,
    };
    scheduleTransform();
  }

  function handlePointerUp(event: React.PointerEvent<SVGSVGElement>) {
    if (dragStartRef.current) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was already released.
      }
    }
    dragStartRef.current = null;
    setIsDragging(false);
  }

  function selectRingOrNode(nodeId: string) {
    setSelectedNodeId(nodeId);
    onFocusNodeChange(nodeId);
    resetViewport();
  }

  const canvasCard = (
    <div className={fullscreen ? "ops-graph-modal-card" : "ops-graph-card-inner"}>
      <div className="ops-graph-head">
        <div>
          <h3>Đồ thị Mạng lưới Gian lận (Mule-Ring Graph)</h3>
          {graph && (
            <p className="ops-graph-stats">
              Toàn mạng lưới: <b>{graph.summary.total_nodes} nút</b> ·{" "}
              <b>{graph.summary.total_edges} cạnh</b> ·{" "}
              <span className="ops-graph-stat-alert">
                {graph.summary.suspect_rings_count} cụm nghi vấn
              </span>{" "}
              (Fan-in: {graph.summary.fan_in_accounts_count}, Shared Dev/IP:{" "}
              {graph.summary.shared_infra_clusters_count}) · Đang vẽ{" "}
              <b>{visibleNodes.length}</b> nút
            </p>
          )}
        </div>
        <div className="ops-graph-head-actions">
          <select
            aria-label="Khung thời gian phân tích đồ thị"
            value={windowHours}
            onChange={(event) => onWindowHoursChange(Number(event.target.value))}
          >
            <option value={24}>24 giờ qua</option>
            <option value={168}>7 ngày qua</option>
            <option value={720}>30 ngày qua</option>
          </select>
          {focusNodeId && (
            <button
              type="button"
              className="ops-graph-chip-btn is-active"
              onClick={() => {
                onFocusNodeChange(null);
                setSelectedNodeId(null);
                resetViewport();
              }}
            >
              <RotateCcw size={14} /> Toàn mạng lưới
            </button>
          )}
          <button
            type="button"
            className="ops-graph-chip-btn"
            onClick={() => setFullscreen((open) => !open)}
            aria-label={fullscreen ? "Thu nhỏ đồ thị" : "Mở toàn màn hình"}
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{fullscreen ? "Thu gọn" : "Toàn màn hình"}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="ops-threats-error-box" role="alert">
          <span>{error}</span>
          <button type="button" disabled={loading} onClick={onRetry}>
            {loading ? "Đang tải…" : "Thử tải lại"}
          </button>
        </div>
      ) : !graph ? (
        <div className="ops-empty-state">Đang tải dữ liệu đồ thị mạng lưới…</div>
      ) : (
        <>
          {graph.suspect_rings.length > 0 && (
            <div className="ops-graph-rings-panel">
              <div className="ops-graph-rings-head">
                <div className="ops-graph-rings-title">
                  <b>Cụm đường dây nghi vấn ({filteredRings.length})</b>
                  <select
                    aria-label="Lọc loại cụm nghi vấn"
                    value={ringPatternFilter}
                    onChange={(event) => {
                      setRingPatternFilter(event.target.value as RingPatternFilter);
                      setRingsPage(1);
                    }}
                  >
                    <option value="all">Tất cả loại cụm ({graph.suspect_rings.length})</option>
                    <option value="FAN_IN_MULE">Nhận tiền rải rác (Fan-in)</option>
                    <option value="FAN_OUT_BURST">Tẩu tán nhanh (Fan-out)</option>
                    <option value="SHARED_DEVICE">Dùng chung thiết bị</option>
                    <option value="SHARED_IP">Dùng chung IP</option>
                  </select>
                </div>
                {totalRingPages > 1 && (
                  <div className="ops-queue-pagination">
                    <button
                      type="button"
                      className="ops-page-btn"
                      disabled={safeRingPage <= 1}
                      onClick={() => setRingsPage((p) => Math.max(1, p - 1))}
                    >
                      Trước
                    </button>
                    <span>
                      {safeRingPage}/{totalRingPages}
                    </span>
                    <button
                      type="button"
                      className="ops-page-btn"
                      disabled={safeRingPage >= totalRingPages}
                      onClick={() =>
                        setRingsPage((p) => Math.min(totalRingPages, p + 1))
                      }
                    >
                      Sau
                    </button>
                  </div>
                )}
              </div>
              <div
                className="ops-graph-rings-strip"
                aria-label="Các cụm đường dây nghi vấn"
              >
                {paginatedRings.map((ring) => {
                  const isFocused = focusNodeId === ring.hub_node_id;
                  return (
                    <button
                      key={ring.ring_id}
                      type="button"
                      className={`ops-graph-ring-pill ${isFocused ? "is-focused" : ""}`}
                      onClick={() => selectRingOrNode(ring.hub_node_id)}
                    >
                      <div className="ops-graph-ring-pill-top">
                        <b>{ringPatternLabel(ring.pattern)}</b>
                        <span>{ring.risk_score}đ</span>
                      </div>
                      <small>{ring.summary}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="ops-graph-toolbar">
            <label className="ops-graph-search">
              <Search size={14} />
              <input
                value={nodeSearch}
                onChange={(event) => setNodeSearch(event.target.value)}
                placeholder="Tìm STK, khách hàng, mã thiết bị, IP trên đồ thị…"
              />
              {nodeSearch && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm nút"
                  onClick={() => setNodeSearch("")}
                >
                  <X size={13} />
                </button>
              )}
            </label>
            <div className="ops-graph-type-filters" role="group" aria-label="Lọc loại nút">
              {(Object.keys(NODE_TYPE_META) as NodeType[]).map((typeKey) => {
                const meta = NODE_TYPE_META[typeKey];
                const active = enabledTypes[typeKey];
                return (
                  <button
                    key={typeKey}
                    type="button"
                    aria-pressed={active}
                    className={`ops-graph-type-chip ${active ? "is-on" : ""}`}
                    onClick={() =>
                      setEnabledTypes((prev) => ({
                        ...prev,
                        [typeKey]: !prev[typeKey],
                      }))
                    }
                  >
                    <i style={{ background: meta.color }} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <div className="ops-graph-zoom-controls">
              <button
                type="button"
                aria-label="Thu nhỏ đồ thị"
                onClick={() => stepZoom(1 / 1.2)}
              >
                <ZoomOut size={15} />
              </button>
              <span ref={zoomLabelRef}>100%</span>
              <button
                type="button"
                aria-label="Phóng to đồ thị"
                onClick={() => stepZoom(1.2)}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                aria-label="Đặt lại góc nhìn"
                onClick={resetViewport}
              >
                <RotateCcw size={14} />
              </button>
            </div>
          </div>

          <div className="ops-graph-stage">
            <div
              ref={viewportRef}
              className={`ops-graph-viewport ${fullscreen ? "is-fullscreen" : ""}`}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
                className={`ops-graph-svg ${isDragging ? "is-grabbing" : ""}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                aria-label="Sơ đồ mạng lưới giao dịch, thiết bị và IP có thể kéo thả và phóng to thu nhỏ"
              >
                <defs>
                  <pattern
                    id="ops-graph-grid"
                    width="32"
                    height="32"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 32 0 L 0 0 0 32"
                      fill="none"
                      stroke="#e2e8f0"
                      strokeWidth="0.7"
                      strokeOpacity="0.6"
                    />
                  </pattern>
                </defs>
                <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#ops-graph-grid)" />
                <g
                  ref={groupRef}
                  style={{ willChange: "transform" }}
                  transform={formatGraphTransform(1, 0, 0)}
                >
                  {visibleEdges.map((edge) => {
                    const p1 = positions.get(edge.source);
                    const p2 = positions.get(edge.target);
                    if (!p1 || !p2) return null;
                    const isHighlighted =
                      !isDragging &&
                      (activeSelectedNode?.id === edge.source ||
                        activeSelectedNode?.id === edge.target ||
                        hoveredNodeId === edge.source ||
                        hoveredNodeId === edge.target);
                    const strokeColor =
                      edge.edge_type === "TRANSFERRED_TO"
                        ? isHighlighted
                          ? "#2563eb"
                          : "#94a3b8"
                        : isHighlighted
                          ? "#d97706"
                          : "#f59e0b";
                    const midX = (p1.x + p2.x) / 2;
                    const midY = (p1.y + p2.y) / 2;
                    return (
                      <g key={`${edge.source}-${edge.target}-${edge.edge_type}`}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={strokeColor}
                          strokeOpacity={isHighlighted ? 0.95 : 0.65}
                          strokeWidth={
                            (edge.tx_count > 1 ? 2.4 : 1.5) *
                            (isHighlighted ? 1.4 : 1)
                          }
                          strokeDasharray={
                            edge.edge_type === "TRANSFERRED_TO" ? undefined : "5 3"
                          }
                        />
                        {isHighlighted && edge.total_amount > 0 && (
                          <text
                            x={midX}
                            y={midY - 4}
                            textAnchor="middle"
                            fontSize={10}
                            fontWeight="600"
                            fill="#1e293b"
                          >
                            {edge.tx_count} GD · {fmt(edge.total_amount)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {visibleNodes.map((node) => {
                    const placed = positions.get(node.id);
                    if (!placed) return null;
                    const isSelected = activeSelectedNode?.id === node.id;
                    const isHovered = !isDragging && hoveredNodeId === node.id;
                    const isFocused = focusNodeId === node.id;
                    const baseColor = node.blacklisted
                      ? "#dc2626"
                      : NODE_TYPE_META[node.node_type].color;
                    const showLabel =
                      !lowDetail ||
                      isSelected ||
                      isHovered ||
                      isFocused ||
                      placed.isHub ||
                      node.blacklisted;
                    return (
                      <g
                        key={node.id}
                        className="ops-graph-node"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseEnter={() => {
                          if (!dragStartRef.current) setHoveredNodeId(node.id);
                        }}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onClick={() => setSelectedNodeId(node.id)}
                      >
                        {(isSelected || isFocused || node.blacklisted) && (
                          <circle
                            cx={placed.x}
                            cy={placed.y}
                            r={placed.radius + 5}
                            fill="none"
                            stroke={isSelected ? "#1d4ed8" : "#ef4444"}
                            strokeWidth={isSelected ? 2.5 : 1.5}
                            strokeDasharray={isSelected ? undefined : "3 2"}
                          />
                        )}
                        <circle
                          cx={placed.x}
                          cy={placed.y}
                          r={placed.radius}
                          fill={baseColor}
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                        <text
                          x={placed.x}
                          y={placed.y + 3.5}
                          textAnchor="middle"
                          fontSize={8.5}
                          fontWeight="700"
                          fill="#ffffff"
                          pointerEvents="none"
                        >
                          {NODE_TYPE_META[node.node_type].short}
                        </text>
                        {showLabel && (
                          <text
                            x={placed.x}
                            y={placed.y + placed.radius + 14}
                            textAnchor="middle"
                            fontSize={10.5}
                            fontWeight={placed.isHub || isSelected ? "700" : "500"}
                            fill="#0f172a"
                            pointerEvents="none"
                          >
                            {node.label.length > 24
                              ? `${node.label.slice(0, 22)}…`
                              : node.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
              <div className="ops-graph-hint">
                Kéo chuột để di chuyển · Cuộn chuột để thu phóng · Bấm vào nút để xem chi tiết
              </div>
            </div>

            <aside className="ops-graph-inspector" aria-label="Chi tiết nút đang chọn">
              {activeSelectedNode ? (
                <>
                  <div className="ops-graph-inspector-head">
                    <span
                      className="ops-graph-node-tag"
                      style={{
                        background:
                          NODE_TYPE_META[activeSelectedNode.node_type].color,
                      }}
                    >
                      {NODE_TYPE_META[activeSelectedNode.node_type].label}
                    </span>
                    {activeSelectedNode.blacklisted && (
                      <span className="verdict-pill is-danger">
                        Trong Blacklist
                      </span>
                    )}
                  </div>
                  <h4>{activeSelectedNode.label}</h4>
                  <p className="ops-graph-inspector-meta">
                    Bậc kết nối: <b>{activeSelectedNode.degree}</b> · Mức rủi ro:{" "}
                    <b>{activeSelectedNode.risk_level}</b>
                  </p>
                  <div className="ops-graph-inspector-actions">
                    <button
                      type="button"
                      className="ops-graph-chip-btn is-active"
                      onClick={() => selectRingOrNode(activeSelectedNode.id)}
                    >
                      <Crosshair size={14} /> Tập trung 1-hop quanh nút này
                    </button>
                    {focusNodeId && (
                      <button
                        type="button"
                        className="ops-graph-chip-btn"
                        onClick={() => {
                          onFocusNodeChange(null);
                          resetViewport();
                        }}
                      >
                        Quay về toàn mạng
                      </button>
                    )}
                  </div>
                  <div className="ops-graph-edge-list">
                    <b>Kết nối liên quan ({connectedEdges.length})</b>
                    {connectedEdges.length === 0 ? (
                      <small>Không có cạnh hiển thị theo bộ lọc hiện tại.</small>
                    ) : (
                      <ul>
                        {connectedEdges.map((edge) => {
                          const otherId =
                            edge.source === activeSelectedNode.id
                              ? edge.target
                              : edge.source;
                          const other = nodeById.get(otherId);
                          return (
                            <li
                              key={`${edge.source}-${edge.target}-${edge.edge_type}`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedNodeId(otherId)}
                              >
                                <span>{edgeTypeLabel(edge.edge_type)}</span>
                                <b>{other?.label ?? otherId}</b>
                                <small>
                                  {edge.tx_count} giao dịch ·{" "}
                                  {fmt(edge.total_amount)}
                                </small>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </>
              ) : (
                <div className="ops-graph-inspector-empty">
                  <ShieldAlert size={22} />
                  <b>Chọn nút hoặc cụm nghi vấn</b>
                  <p>
                    Bấm vào một cụm cảnh báo phía trên để cô lập nhanh mạng lưới
                    1-hop (Ego-network), hoặc bấm trực tiếp vào bất kỳ nút nào
                    trên sơ đồ để soi đường đi dòng tiền và hạ tầng dùng chung.
                  </p>
                </div>
              )}
            </aside>
          </div>

          <div className="ops-graph-legend">
            <span>
              <i style={{ background: "#2563eb" }} /> Người gửi
            </span>
            <span>
              <i style={{ background: "#0d9488" }} /> Tài khoản nhận
            </span>
            <span>
              <i style={{ background: "#dc2626" }} /> Trong Blacklist
            </span>
            <span>
              <i style={{ background: "#d97706" }} /> Thiết bị
            </span>
            <span>
              <i style={{ background: "#7c3aed" }} /> Địa chỉ IP
            </span>
            <span>
              <em className="solid" /> Chuyển tiền
            </span>
            <span>
              <em className="dashed" /> Chung thiết bị / IP
            </span>
          </div>
        </>
      )}
    </div>
  );

  if (!fullscreen) return canvasCard;

  return (
    <div
      className="ops-graph-fullscreen-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Đồ thị Mạng lưới Gian lận toàn màn hình"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setFullscreen(false);
      }}
    >
      {canvasCard}
    </div>
  );
}
