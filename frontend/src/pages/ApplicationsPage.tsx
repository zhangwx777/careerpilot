import { useCallback, useRef, useState } from "react";
import { Brain, CaretDown, ClipboardText, PencilSimple, Plus, Trash, Tray } from "@phosphor-icons/react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { api } from "../api";
import { ContextBar } from "../components/DesignPrimitives";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MomentActionLink } from "../components/MomentAction";
import { Pagination } from "../components/Pagination";
import { StatusRail } from "../components/StatusRail";
import { ProgressCheck, StageHistory } from "../components/ProgressCheck";
import { useRequestScope } from "../hooks/useRequestScope";
import { usePagedList } from "../hooks/usePagedList";
import { formatDate, formatDateTime, timeLabel } from "../format";
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationStatus,
} from "../types";

const pageSize = 12;

type Filters = { page: number; query: string; statusFilter: ApplicationStatus | "" };
type Change = { pending: boolean; status?: ApplicationStatus; error?: string };

export function ApplicationsPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [filters, setFilters] = useState<Filters>(() => state?.ledger ?? { page: 1, query: "", statusFilter: "" });
  const { page, query, statusFilter } = filters;
  const [removalTarget, setRemovalTarget] = useState<Application | null>(null);
  const [changes, setChanges] = useState<Record<number, Change>>({});
  const [expanded, setExpanded] = useState<number | null>(null);
  const filterRef = useRef<HTMLSelectElement>(null);
  const load = useCallback((signal: AbortSignal) => api.applications.list({
    page, page_size: pageSize, q: query.trim(), status: statusFilter || undefined, include_alerts: true,
  }, signal), [page, query, statusFilter]);
  const capture = useRequestScope(load);
  const { data, setData, error, reload } = usePagedList(load);

  function filter(next: Partial<Filters>) {
    setExpanded(null);
    const ledger = { ...filters, page: 1, ...next };
    // Controlled inputs must update synchronously, even while the router is transitioning.
    setFilters(ledger);
    navigate(".", { replace: true, state: { ledger } });
  }

  function change(id: number, value: Change) {
    setChanges((current) => ({ ...current, [id]: value }));
  }

  async function transition(application: Application, status: ApplicationStatus) {
    const isCurrent = capture();
    const { id } = application;
    if (changes[id]?.pending) return;
    change(id, { pending: true, status });
    try {
      const updated = await api.applications.transition(id, status);
      change(id, { pending: false });
      if (!isCurrent()) return reload();
      if (statusFilter) {
        if (document.activeElement?.closest(".ledger-row")) filterRef.current?.focus();
        if (data?.items.length === 1 && page > 1) filter({ page: page - 1 });
        else reload();
      } else {
        setData((current) => current && {
          ...current,
          items: current.items.map((item) => item.id === id ? { ...item, status: updated.status } : item),
        });
      }
    } catch (reason) {
      change(id, { pending: false, status, error: reason instanceof Error ? reason.message : "状态更新失败" });
    }
  }

  async function remove(application: Application) {
    const isCurrent = capture();
    const { id } = application;
    setRemovalTarget(null);
    change(id, { pending: true });
    try {
      await api.applications.remove(id);
      if (!isCurrent()) return reload();
      if (data?.items.length === 1 && page > 1) filter({ page: page - 1 });
      else reload();
    } catch (reason) {
      change(id, { pending: false, error: reason instanceof Error ? reason.message : "删除失败" });
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>投递台账</h1>
          <p>集中记录每一条投递及其当前进度。</p>
        </div>
        <MomentActionLink to="/applications/new">
          <Plus size={17} weight="bold" aria-hidden="true" />
          新增投递
        </MomentActionLink>
      </div>

      <ContextBar className="filter-bar applications-filters">
        <div className="search-form auto-search">
          <label htmlFor="application-search" className="sr-only">
            搜索投递
          </label>
          <input
            id="application-search"
            value={query}
            onChange={(event) => filter({ query: event.target.value })}
            placeholder="搜索公司、岗位或备注"
          />
        </div>
        <label className="select-control">
          <span>状态</span>
          <select
            ref={filterRef}
            value={statusFilter}
            onChange={(event) => filter({ statusFilter: event.target.value as ApplicationStatus | "" })}
          >
            <option value="">全部阶段</option>
            {APPLICATION_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
      </ContextBar>

      <ProgressCheck onApplied={reload} />
      <div className="ledger">
        {error ? (
          <div className="notice error" role="alert">
            {error} <button className="button ghost compact-button" onClick={reload}>按当前条件重试</button>
          </div>
        ) : !data ? (
          <div className="loading-state" aria-label="正在读取投递记录">
            <span className="skeleton" /><span className="skeleton" /><span className="skeleton" />
          </div>
        ) : data.items.length === 0 ? (
          <div className="empty-state">
            <Tray size={36} weight="duotone" aria-hidden="true" />
            <strong>{query || statusFilter ? "没有匹配的投递" : "还没有投递记录"}</strong>
            <span>{query || statusFilter ? "调整搜索条件后再试。" : "先新增公司和岗位，再记录投递。"}</span>
          </div>
        ) : (
          <div className="ledger-rows">
            <div className="ledger-head">
              <span>公司 / 岗位</span><span>投递时间</span><span>投递阶段</span><span>操作</span>
            </div>
            {data.items.map((application) => {
              const company = application.position.company;
              const position = application.position;
              const change = changes[application.id];
              const open = expanded === application.id;
              return (
                <article className="ledger-row" key={application.id} onKeyDown={(event) => {
                  if (open && event.key === "Escape" && event.target instanceof HTMLButtonElement) setExpanded(null);
                }}>
                  <div className="ledger-application-target">
                    <strong title={company.name}>{company.name}</strong>
                    <details className="ledger-position-details">
                      <summary className="ledger-position-title" title={position.title} aria-label={`岗位：${position.title}（展开或收起全称）`}>
                        <span>{position.title}</span><CaretDown size={13} aria-hidden="true" />
                      </summary>
                    </details>
                    <span className="ledger-created">
                      创建于 {formatDate(application.created_at)}
                      {!position.jd_text?.trim() && (
                        <em className="jd-missing" title="备战分析需要 JD，可在编辑投递时补充">缺 JD</em>
                      )}
                    </span>
                  </div>
                  <div className="date-cell" data-label="投递时间">
                    {formatDate(application.applied_at)}
                  </div>
                  <div className="status-action" data-label="投递阶段">
                    <select
                      aria-label={`推进 ${company.name} ${position.title} 的状态`}
                      value={application.status}
                      aria-disabled={change?.pending}
                      onChange={(event) => void transition(application, event.target.value as ApplicationStatus)}
                    >
                      {APPLICATION_STATUSES.map((status) => (
                        <option key={status} value={status} disabled={change?.pending || status === application.status}>
                          {status === application.status && change?.pending && change.status ? `更新为${change.status}…` : status}
                        </option>
                      ))}
                    </select>
                    <button className="history-toggle" type="button" aria-expanded={open}
                      onClick={() => setExpanded(open ? null : application.id)}>
                      阶段记录 <CaretDown size={12} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="row-actions">
                    <Link to={`/intel?application_id=${application.id}`}>
                      <Brain size={15} aria-hidden="true" />面经
                    </Link>
                    <Link to={`/planner?application_id=${application.id}`}>
                      <ClipboardText size={15} aria-hidden="true" />备战
                    </Link>
                    <Link to={`/applications/${application.id}/edit`}>
                      <PencilSimple size={15} aria-hidden="true" />编辑
                    </Link>
                    <button className="danger-action" type="button" disabled={change?.pending} onClick={() => setRemovalTarget(application)}>
                      <Trash size={15} aria-hidden="true" />删除
                    </button>
                  </div>
                  {change?.pending && <div className={change.status ? "sr-only" : "ledger-feedback"} role="status">
                    {change.status ? `正在更新为${change.status}…` : "正在删除…"}
                  </div>}
                  {change?.error && <div className="ledger-feedback" role="alert">
                    {change.error}
                    <button className="button ghost compact-button" onClick={(event) => {
                      if (!change.status) return setRemovalTarget(application);
                      event.currentTarget.closest("article")?.querySelector("select")?.focus();
                      void transition(application, change.status);
                    }}>{change.status ? `重试更新为${change.status}` : "重新确认删除"}</button>
                  </div>}
                  {application.alerts?.map((alert) => (
                    <Link className="ledger-alert" key={alert.node_id} to={`/timeline?focus=${alert.node_id}`}>
                      {alert.alert_types.map((label) => <span className={`alert-chip alert-${label}`} key={label}>{label}</span>)}
                      {alert.node_type} · {timeLabel(alert.time_mode)} {formatDateTime(alert.at)}
                    </Link>
                  ))}
                  {application.note && <p className="row-note">{application.note}</p>}
                  {open && <div className="ledger-details">
                    <StatusRail status={application.status} />
                    <StageHistory key={application.status} applicationId={application.id} />
                  </div>}
                </article>
              );
            })}
          </div>
        )}
      </div>
      {data && !error && <Pagination page={page} pageSize={pageSize} total={data.total} onChange={(page) => filter({ page })} />}
      <ConfirmDialog
        open={Boolean(removalTarget)}
        title="删除这条投递记录？"
        description={removalTarget ? `${removalTarget.position.company.name} · ${removalTarget.position.title} 将从投递台账中删除。` : ""}
        onCancel={() => setRemovalTarget(null)}
        onConfirm={() => { if (removalTarget) void remove(removalTarget); }}
      />
    </section>
  );
}
