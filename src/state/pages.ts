// Quickview is three short pages. They share one component and its code, so
// moving between them is instant.
export type Page = "quick" | "experience" | "projects"

export const PAGES: { page: Page; path: string; label: string }[] = [
  { page: "quick", path: "/", label: "Home" },
  { page: "experience", path: "/experience", label: "Experience" },
  { page: "projects", path: "/projects", label: "Projects" },
]

export const isPage = (mode: string): mode is Page => PAGES.some((item) => item.page === mode)

/** The page at an address, if there is one. The old Quickview addresses open the home page. */
export const pageOf = (pathname: string): Page | undefined => {
  if (/^\/(quickview|resume|index\.html)?\/?$/.test(pathname)) return "quick"
  const path = pathname.replace(/\/$/, "")
  return PAGES.find((item) => item.path === path)?.page
}
