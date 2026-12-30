import {
  CalendarDots,
  CaretLeft,
  CaretRight,
  ListBullets,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api } from "../api";
import { calendarDayKey, calendarMonthForDateKey, dateKey, monthGrid } from "../calendar";
import { Pagination } from "../components/Pagination";
import { formatDateTime } from "../format";
import {
  NODE_STATUSES,
  type NodeStatus,
  type Page,
  type TimelineAlert,
  type TimelineNode,
} from "../types";

const pageSize = 12;
const weekDays = ["一", "二", "三", "四", "五", "六", "日"];

function timelineDate(node: TimelineNode) {
  return node.time_mode === "截止窗口"
    ? node.ends_at ?? node.scheduled_at
    : node.scheduled_at;
}

function calendarTime(node: TimelineNode) {
  const value = timelineDate(node);
  return value
    ? new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value))
    : ""
}

function alertLabel(alert: TimelineAlert) {
  return <span className={`alert-chip alert-${alert}`}>{alert}</span>;
}

interface TimelineItemProps {
  node: TimelineNode;
  focused?: boolean;
  updatingId: number | null;
  onStatusChange: (node: TimelineNode, status: NodeStatus) => void;
}

function TimelineItem({ node, focused, updatingId, onStatusChange }: TimelineItemProps) {
  return (
    <article
      tabIndex={-1}
      id={`timeline-node-${node.id}`}
      className={`timeline-item is-${node.status}${focused ? " is-focused" : ""}`}
    >
      <div className="timeline-date-block">
        <strong>{node.time_mode === "截止窗口" ? `截止 ${formatDateTime(timelineDate(node))}` : formatDateTime(node.scheduled_at)}</strong>
        <span>{node.time_mode === "截止窗口" ? "截止时间" : node.ends_at ? `至 ${formatDateTime(node.ends_at)}` : "未记录结束时间"}</span>
      </div>
      <div className="timeline-target">
        <div>
          <span className="node-type">{node.node_type}</span>
          {node.status !== "待处理" && <span className={`timeline-state is-${node.status}`}>{node.status === "已完成" ? "✓ 已完成" : node.status}</span>}
          {node.alert_types.map((alert) => <span key={alert}>{alertLabel(alert)}</span>)}
        </div>
        {node.title && <strong>{node.title}</strong>}
        <span>{node.application.position.company.name} · {node.application.position.title} · {node.source ?? "来源未记录"}</span>
        {node.detail && <span>{node.detail}</span>}
        {node.conflict_node_ids.length > 0 && (
          <small>与节点 #{node.conflict_node_ids.join("、#")} 时间冲突</small>
        )}
      </div>
      <label className="timeline-status-control">
        <span className="sr-only">更新节点状态</span>
        <select
          aria-label={`更新节点状态：${node.application.position.company.name} · ${node.application.position.title} · ${node.title || node.node_type} · ${formatDateTime(timelineDate(node))}`}
          value={node.status}
          disabled={updatingId === node.id}
          onChange={(event) => onStatusChange(node, event.target.value as NodeStatus)}
        >
          {NODE_STATUSES.map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
    </article>
  );
}

export function TimelinePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFocus = Number(searchParams.get("focus"));
  const focusId = Number.isSafeInteger(requestedFocus) && requestedFocus > 0 ? requestedFocus : null;
  const initialDate = searchParams.get("date") || dateKey(new Date());
  const [view, setView] = useState<"list" | "calendar">("list");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<NodeStatus | "">("");
  const [listData, setListData] = useState<Page<TimelineNode>>({
    items: [], total: 0, page: 1, page_size: pageSize,
  });
  const [focusedNode, setFocusedNode] = useState<TimelineNode | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    return calendarMonthForDateKey(initialDate);
  });
  const [calendarNodes, setCalendarNodes] = useState<TimelineNode[]>([]);
  const [selectedDay, setSelectedDay] = useState(initialDate || dateKey(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("preparation-task-updated", refresh);
    window.addEventListener("preparation-plan-updated", refresh);
    return () => {
      window.removeEventListener("preparation-task-updated", refresh);
      window.removeEventListener("preparation-plan-updated", refresh);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    setFocusedNode(null);
    async function loadList() {
      try {
        const result = await api.timeline.list({ page, page_size: pageSize, status: statusFilter || undefined }, signal);
        if (signal.aborted) return;
        setListData(result);
        if (focusId !== null && !result.items.some((item) => item.id === focusId)) {
          const { items } = await api.timeline.list({ node_id: focusId, page_size: 1 }, signal);
          if (signal.aborted) return;
          setFocusedNode(items[0] ?? null);
          if (!items.length) setError("要查看的日程已不存在。");
        }
      } catch (reason) {
        if (!signal.aborted) setError(reason instanceof Error ? reason.message : "日程读取失败");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void loadList();
    return () => controller.abort();
  }, [focusId, page, revision, statusFilter]);

  const days = useMemo(() => monthGrid(calendarMonth), [calendarMonth]);

  useEffect(() => {
    let cancelled = false;
    const rangeStart = new Date(days[0]);
    const rangeEnd = new Date(days[days.length - 1]);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);
    const startAt = new Date(calendarDayKey(rangeStart) + "T00:00:00+08:00").toISOString();
    const endAt = new Date(calendarDayKey(rangeEnd) + "T00:00:00+08:00").toISOString();
    async function loadCalendar() {
      try {
        const first = await api.timeline.list({
          page: 1,
          page_size: 100,
          start: startAt,
          end: endAt,
          status: statusFilter || undefined,
        });
        const items = [...first.items];
        for (let nextPage = 2; items.length < first.total; nextPage += 1) {
          const next = await api.timeline.list({
            page: nextPage,
            page_size: 100,
            start: startAt,
            end: endAt,
            status: statusFilter || undefined,
          });
          items.push(...next.items);
        }
        if (!cancelled) setCalendarNodes(items);
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "月历读取失败");
      }
    }
    loadCalendar();
    return () => { cancelled = true; };
  }, [days, revision, statusFilter]);

  useEffect(() => {
    if (!focusId || loading) return;
    const target = document.getElementById(`timeline-node-${focusId}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }, [focusId, loading, view]);

  const nodesByDay = useMemo(() => {
    const grouped = new Map<string, TimelineNode[]>();
    for (const item of calendarNodes) {
      const value = timelineDate(item);
      if (!value) continue;
      const key = dateKey(new Date(value));
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return grouped;
  }, [calendarNodes]);

  async function updateStatus(node: TimelineNode, status: NodeStatus) {
    setUpdatingId(node.id);
    setError("");
    try {
      await api.timeline.transition(node.id, status);
      window.dispatchEvent(new Event("preparation-task-updated"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "状态更新失败");
    } finally {
      setUpdatingId(null);
    }
  }

  function moveMonth(offset: number) {
    setCalendarMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + offset, 1)));
  }

  function resetMonth() {
    const today = new Date();
    setSelectedDay(dateKey(today));
    setCalendarMonth(calendarMonthForDateKey(dateKey(today)));
  }

  function clearFocus() {
    if (focusId === null) return;
    const params = new URLSearchParams(searchParams);
    params.delete("focus");
    setSearchParams(params, { replace: true });
  }

  const listItems = focusedNode && focusedNode.id === focusId ? [focusedNode, ...listData.items] : listData.items;
  const selectedNodes = nodesByDay.get(selectedDay) ?? [];

  return (
    <section>
      <div className="page-heading timeline-heading">
        <div>
          <span className="eyebrow">完整日程</span>
          <h1>求职地图</h1>
          <p>集中查看面试、笔试、测评和截止日期，按列表或月历管理已确认的求职节点。完成安排不等于通过该轮。</p>
        </div>
        <div className="view-switch" aria-label="切换时间线视图">
          <button className={view === "list" ? "active" : ""} type="button" onClick={() => setView("list")}>
            <ListBullets size={17} aria-hidden="true" />列表
          </button>
          <button className={view === "calendar" ? "active" : ""} type="button" onClick={() => setView("calendar")}>
            <CalendarDots size={17} aria-hidden="true" />月历
          </button>
        </div>
      </div>

      <div className="filter-bar timeline-filters">
        <label className="select-control">
          <span>状态</span>
          <select value={statusFilter} onChange={(event) => { clearFocus(); setStatusFilter(event.target.value as NodeStatus | ""); setPage(1); }}>
            <option value="">全部状态</option>
            {NODE_STATUSES.map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}

      {view === "list" ? (
        <div>
          <div className="panel timeline-list">
            {loading ? (
              <div className="loading-state" aria-label="正在读取时间线">
                <span className="skeleton" /><span className="skeleton" /><span className="skeleton" />
              </div>
            ) : listItems.length === 0 ? (
              <div className="empty-state">
                <CalendarDots size={36} weight="duotone" aria-hidden="true" />
                <strong>还没有安排</strong>
                <span>从智能录入确认一条通知后，它会出现在这里。</span>
              </div>
            ) : listItems.map((item) => (
              <TimelineItem key={item.id} node={item} focused={item.id === focusId} updatingId={updatingId} onStatusChange={updateStatus} />
            ))}
          </div>
          <Pagination page={page} pageSize={pageSize} total={listData.total} onChange={(next) => { clearFocus(); setPage(next); }} />
        </div>
      ) : (
        <div className="calendar-layout">
          <section className="panel calendar-panel">
            <div className="calendar-toolbar">
              <div>
                <strong>{calendarMonth.getUTCFullYear()} 年 {calendarMonth.getUTCMonth() + 1} 月</strong>
                <span>点击日期查看当天详情</span>
              </div>
              <div>
                <button type="button" aria-label="上个月" onClick={() => moveMonth(-1)}><CaretLeft /></button>
                <button type="button" onClick={resetMonth}>本月</button>
                <button type="button" aria-label="下个月" onClick={() => moveMonth(1)}><CaretRight /></button>
              </div>
            </div>
            <div className="calendar-weekdays">{weekDays.map((day) => <span key={day}>周{day}</span>)}</div>
            <div className="calendar-grid">
              {days.map((day) => {
                const key = calendarDayKey(day);
                const items = nodesByDay.get(key) ?? [];
                const completed = items.filter((item) => item.status === "已完成").length;
                return (
                  <button
                    type="button"
                    key={key}
                    className={`${day.getUTCMonth() !== calendarMonth.getUTCMonth() ? "outside" : ""}${selectedDay === key ? " selected" : ""}`}
                    onClick={() => setSelectedDay(key)}
                  >
                    <span className="day-number">{day.getUTCDate()}</span>
                    {completed > 0 && <span className="calendar-completed">✓ 已完成 {completed}/{items.length}</span>}
                    {items.length > 0 && <span className="calendar-events">
                      {items.slice(0, 2).map((item) => (
                        <span
                          className={`calendar-event is-${item.status} ${item.node_type === "网申截止" || item.node_type === "测评" ? "is-deadline" : "is-interview"} ${item.alert_types.map((alert) => `is-${alert}`).join(" ")}`}
                          key={item.id}
                        >
                          <b>{item.node_type}{item.status !== "待处理" && ` · ${item.status === "已完成" ? "✓ 已完成" : item.status}`}</b>
                          <span>{item.application.position.company.name} · {calendarTime(item)}</span>
                        </span>
                      ))}
                      {items.length > 2 && <span className="calendar-more">还有 {items.length - 2} 项</span>}
                    </span>}
                  </button>
                );
              })}
            </div>
          </section>
          <aside className="panel day-detail">
            <div className="section-title">
              <Warning size={20} weight="duotone" aria-hidden="true" />
              <div><h2>{selectedDay}</h2><span>{selectedNodes.length} 项安排</span></div>
            </div>
            {selectedNodes.length === 0 ? (
              <p className="quiet-empty">当天没有安排。</p>
            ) : selectedNodes.map((item) => (
              <TimelineItem key={item.id} node={item} focused={item.id === focusId} updatingId={updatingId} onStatusChange={updateStatus} />
            ))}
          </aside>
        </div>
      )}
    </section>
  );
}
