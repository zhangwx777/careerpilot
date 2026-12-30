import {
  ArrowsLeftRight,
  ChatsTeardrop,
  ClipboardText,
  Compass,
  Folders,
  MapTrifold,
  NewspaperClipping,
  Scan,
  ShieldCheck,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";

import { loadDraft } from "../drafts";
import { UpdateBadge } from "./UpdateBadge";

const links = [
  { to: "/dashboard", label: "求职总览", icon: Compass, group: "总览" },
  { to: "/applications", label: "投递台账", icon: Folders, group: "记录" },
  { to: "/smart-entry", label: "智能录入", icon: Scan, group: "记录" },
  { to: "/timeline", label: "求职地图", icon: MapTrifold, group: "记录" },
  { to: "/intel", label: "面经情报", icon: ChatsTeardrop, group: "分析" },
  { to: "/planner", label: "备战中心", icon: ClipboardText, group: "分析" },
  { to: "/daily-briefings", label: "每日简报", icon: NewspaperClipping, group: "分析" },
  { to: "/settings", label: "模型设置", icon: SlidersHorizontal, group: "工作区" },
];

const appearanceKey = "careerpilot:appearance";
const defaultAppearance = { glass: "soft", wallpaper: "standard" };
const glassModes = ["clear", "soft", "solid"];
const wallpaperModes = ["prominent", "standard", "subtle"];

export function Layout() {
  const desktopNavRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const { pathname, key, hash, search } = useLocation();
  const navigation = useNavigationType();
  const mainRef = useRef<HTMLElement>(null);
  const positions = useRef(new Map<string, number>());
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    const main = mainRef.current!;
    const workspace = main.parentElement!;
    const scroller = () => window.matchMedia("(max-width: 760px)").matches
      ? document.documentElement : workspace;
    const save = () => positions.current.set(key, scroller().scrollTop);
    const changed = previousPath.current !== pathname;
    previousPath.current = pathname;
    const top = navigation === "POP" ? positions.current.get(key) : undefined;
    const anchored = hash || (pathname === "/timeline" && new URLSearchParams(search).has("focus"));
    let observer: ResizeObserver | undefined;
    if (!anchored && top !== undefined) {
      // A returning list may still be displaying its loading skeleton.
      const restore = () => {
        const root = scroller();
        root.scrollTop = top;
        if (Math.abs(root.scrollTop - top) < 1) observer?.disconnect();
      };
      observer = new ResizeObserver(restore);
      observer.observe(main);
      restore();
      main.focus({ preventScroll: true });
    } else if (changed) {
      scroller().scrollTop = 0;
      const heading = main.querySelector("h1");
      if (heading) heading.tabIndex = -1;
      (heading ?? main).focus({ preventScroll: true });
    }
    const stopRestoring = () => observer?.disconnect();
    const timeout = observer && window.setTimeout(stopRestoring, 3000);
    workspace.addEventListener("wheel", stopRestoring);
    workspace.addEventListener("touchstart", stopRestoring);
    workspace.addEventListener("keydown", stopRestoring);
    workspace.addEventListener("scroll", save);
    window.addEventListener("scroll", save);
    return () => {
      window.clearTimeout(timeout);
      observer?.disconnect();
      workspace.removeEventListener("wheel", stopRestoring);
      workspace.removeEventListener("touchstart", stopRestoring);
      workspace.removeEventListener("keydown", stopRestoring);
      workspace.removeEventListener("scroll", save);
      window.removeEventListener("scroll", save);
    };
  }, [key, pathname, hash, search, navigation]);

  // Honor choices saved when the workspace exposed appearance controls.
  const [appearance] = useState(() => {
    const saved = loadDraft(window.localStorage, appearanceKey, defaultAppearance);
    return {
      glass: glassModes.includes(saved?.glass) ? saved.glass : defaultAppearance.glass,
      wallpaper: wallpaperModes.includes(saved?.wallpaper) ? saved.wallpaper : defaultAppearance.wallpaper,
    };
  });

  useLayoutEffect(() => {
    const nav = desktopNavRef.current;
    if (!nav) return;

    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) {
      nav.removeAttribute("data-indicator-ready");
      return;
    }

    const positionIndicator = (animate: boolean) => {
      if (!nav.clientWidth) return;
      const top = `${active.getBoundingClientRect().top - nav.getBoundingClientRect().top}px`;
      const height = `${active.offsetHeight}px`;
      const ready = nav.hasAttribute("data-indicator-ready");
      if (ready && top === nav.style.getPropertyValue("--nav-indicator-top") && height === nav.style.getPropertyValue("--nav-indicator-height")) return;

      nav.toggleAttribute("data-indicator-animate", animate && ready);
      nav.style.setProperty("--nav-indicator-top", top);
      nav.style.setProperty("--nav-indicator-height", height);
      nav.setAttribute("data-indicator-ready", "");
    };

    positionIndicator(true);
    const observer = new ResizeObserver(() => positionIndicator(false));
    observer.observe(nav);
    observer.observe(active);
    return () => observer.disconnect();
  }, [pathname]);

  useLayoutEffect(() => {
    const nav = mobileNavRef.current;
    if (!nav) return;
    const revealActive = () => {
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active || !nav.clientWidth) return;
      nav.scrollTo({ left: active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2 });
    };
    const observer = new ResizeObserver(revealActive);
    observer.observe(nav);
    revealActive();
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <div className="app-shell" data-glass={appearance.glass} data-wallpaper={appearance.wallpaper}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><img src="/brand-mark.png" alt="" /></span>
          <div>
            <div className="brand-title">
              <strong>职航</strong>
              <UpdateBadge />
            </div>
            <span>CareerPilot</span>
          </div>
        </div>
        <nav ref={desktopNavRef} className="main-nav" aria-label="主导航">
          <span className="nav-indicator" aria-hidden="true" />
          {links.map(({ icon: Icon, group, ...link }, index) => (
            <div className="nav-group" key={link.to}>
              {(index === 0 || links[index - 1].group !== group) && <span className="nav-group-label">{group}</span>}
              <NavLink to={link.to}>
                <span className="nav-module-icon" aria-hidden="true"><Icon size={17} weight="duotone" /></span>
                {link.label}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="sidebar-note">
          <ShieldCheck size={20} weight="duotone" aria-hidden="true" />
          <span>数据留在本地</span>
        </div>
      </aside>
      <div className="workspace">
        <header className="mobile-header navigation-glass">
          <div className="brand compact">
            <span className="brand-mark" aria-hidden="true"><img src="/brand-mark.png" alt="" /></span>
            <strong>职航</strong>
          </div>
          <nav ref={mobileNavRef} aria-label="移动端导航">
            {links.map(({ icon: Icon, ...link }) => (
              <NavLink key={link.to} to={link.to}>
                <Icon size={18} aria-hidden="true" />
                {link.label}
              </NavLink>
            ))}
          </nav>
          <span className="mobile-nav-hint"><ArrowsLeftRight size={13} aria-hidden="true" />左右滑动查看更多</span>
        </header>
        <main className="page-container" ref={mainRef} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
