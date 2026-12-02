"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Store, Menu, X } from "lucide-react";
import { CompareNav } from "./compare";
export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="FranchiseDekho home">
      <span className="logo-mark">
        <Store size={24} strokeWidth={2} />
      </span>
      <span>
        Franchise<span className="logo-accent">Dekho</span>
      </span>
    </Link>
  );
}
export function Header() {
  const path = usePathname(),
    [menu, setMenu] = useState(false);
  return (
    <header className="site-header">
      <div className="container nav-inner">
        <Logo />
        <nav
          className={"main-nav " + (menu ? "open" : "")}
          aria-label="Main navigation"
        >
          {[
            ["/", "Discover"],
            ["/directory", "Directory"],
            ["/#categories", "Categories"],
            ["/booking", "Booking"],
          ].map(([href, text]) => (
            <Link
              key={href}
              href={href}
              className={path === href ? "active" : ""}
              onClick={() => setMenu(false)}
            >
              {text}
            </Link>
          ))}
        </nav>
        <div className="nav-right">
          <span className="edition">
            <i className="flag" /> India edition
          </span>
          <CompareNav />
          <button
            className="menu-toggle"
            aria-label="Toggle navigation"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
