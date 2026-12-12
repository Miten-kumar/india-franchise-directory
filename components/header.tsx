"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  ChevronDown,
  Compass,
  MapPin,
  IndianRupee,
  Calculator,
  GitCompareArrows,
  Sparkles,
  Utensils,
  ShoppingBag,
  BookOpen,
  HeartPulse,
  BriefcaseBusiness,
  Ellipsis,
  type LucideIcon,
} from "lucide-react";
import { categories, slugify } from "@/lib/catalog";
import { CompareNav } from "./compare";
import { StorefrontIcon } from "./storefront-icon";

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="FranchiseDekho home">
      <span className="logo-mark">
        <StorefrontIcon />
      </span>
      <span>FranchiseDekho</span>
    </Link>
  );
}

type Item = { href: string; label: string; detail?: string; icon: LucideIcon };

const discover: Item[] = [
  {
    href: "/advisor",
    label: "Ask the advisor",
    detail: "Describe your budget and get a cited shortlist",
    icon: Sparkles,
  },
  {
    href: "/directory",
    label: "Browse all brands",
    detail: "Search, filter and compare profiles",
    icon: Compass,
  },
  {
    href: "/directory#find-franchise",
    label: "Search by location",
    detail: "States, union territories and cities",
    icon: MapPin,
  },
  {
    href: "/#investment",
    label: "Browse by investment",
    detail: "Documented setup budget bands",
    icon: IndianRupee,
  },
  {
    href: "/compare",
    label: "Compare franchises",
    detail: "Up to three brands side by side",
    icon: GitCompareArrows,
  },
  {
    href: "/calculators",
    label: "Investment calculator",
    detail: "Estimate setup and monthly costs",
    icon: Calculator,
  },
];
const categoryIcons: LucideIcon[] = [
  Utensils,
  ShoppingBag,
  BookOpen,
  HeartPulse,
  BriefcaseBusiness,
  Ellipsis,
];
const categoryItems: Item[] = categories.map((category, index) => ({
  href: "/categories/" + slugify(category),
  label: category,
  icon: categoryIcons[index],
}));

function NavMenu({
  label,
  items,
  href,
  onNavigate,
}: {
  label: string;
  items: Item[];
  /** When the group also names a destination, the trigger is that link: the
   * menu still opens on hover and focus, and a click goes to the section. */
  href?: string;
  onNavigate: () => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const close = useRef<number>(undefined);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        group.current?.querySelector<HTMLElement>(".nav-trigger")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(close.current), []);

  // Pointer users get the menu on hover; keyboard and touch users click. The
  // short close delay keeps the menu reachable while the pointer travels.
  const hover = (next: boolean) => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    window.clearTimeout(close.current);
    if (next) setOpen(true);
    else close.current = window.setTimeout(() => setOpen(false), 140);
  };

  return (
    <div
      className="nav-group"
      data-open={open}
      ref={group}
      onPointerEnter={() => hover(true)}
      onPointerLeave={() => hover(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {href ? (
        <Link
          href={href}
          className="nav-trigger"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(false);
            onNavigate();
          }}
        >
          {label} <ChevronDown size={15} aria-hidden="true" />
        </Link>
      ) : (
        <button
          type="button"
          className="nav-trigger"
          aria-expanded={open}
          aria-controls={id}
          onClick={() =>
            setOpen((previous) =>
              // A pointer already opened the menu on hover, so a click there
              // keeps it open; touch and keyboard users toggle it.
              window.matchMedia("(hover: hover)").matches ? true : !previous,
            )
          }
        >
          {label} <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      {open && (
        <ul className="nav-menu" id={id} aria-label={label}>
          {items.map(({ href, label: text, detail, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => {
                  setOpen(false);
                  onNavigate();
                }}
              >
                <Icon size={17} aria-hidden="true" />
                <span>
                  {text}
                  {detail && <small>{detail}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const primary = [
  ["/", "Discover"],
  ["/directory", "Directory"],
  ["/about", "How it works"],
] as const;

export function Header() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  return (
    <header className="site-header">
      <div className="container nav-inner">
        <Logo />
        <nav className="main-nav" aria-label="Main navigation">
          <NavMenu
            label="Discover"
            items={discover}
            onNavigate={() => {}}
          />
          <Link
            href="/directory"
            className={path === "/directory" ? "active" : ""}
          >
            Directory
          </Link>
          <NavMenu
            label="Categories"
            href="/#categories"
            items={categoryItems}
            onNavigate={() => {}}
          />
          <Link href="/about" className={path === "/about" ? "active" : ""}>
            How it works
          </Link>
        </nav>
        <div className="nav-right">
          <CompareNav />
          <Link className="nav-cta" href="/booking?interest=list">
            Add your brand
          </Link>
          <button
            className="menu-toggle"
            aria-label="Toggle navigation"
            aria-expanded={menu}
            aria-controls="mobile-nav"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      <div className="mobile-nav" id="mobile-nav" hidden={!menu}>
        <nav className="container" aria-label="Main navigation">
          {primary.map(([href, text]) => (
            <Link key={href} href={href} onClick={() => setMenu(false)}>
              {text}
            </Link>
          ))}
          <h2>Explore</h2>
          {discover.map(({ href, label }) => (
            <Link key={href} href={href} onClick={() => setMenu(false)}>
              {label}
            </Link>
          ))}
          <h2>Categories</h2>
          {categoryItems.map(({ href, label }) => (
            <Link key={href} href={href} onClick={() => setMenu(false)}>
              {label}
            </Link>
          ))}
          <Link
            className="nav-cta"
            href="/booking?interest=list"
            onClick={() => setMenu(false)}
          >
            Add your brand
          </Link>
        </nav>
      </div>
    </header>
  );
}
