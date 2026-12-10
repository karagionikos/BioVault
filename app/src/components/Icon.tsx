// The Design System's 60 icons (D128), inline so they take currentColor and keep their 1.5 px line
// at every size. The file name is the key.

const files = import.meta.glob<string>("../assets/icons/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});
const icons: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [path.slice(path.lastIndexOf("/") + 1, -4), svg]),
);

export type IconSize = "s" | "m" | "l" | "empty";

/** `label` names an icon that means something on its own; without one it's decoration. */
export function Icon({
  name,
  size = "s",
  label,
}: {
  name: string;
  size?: IconSize;
  label?: string;
}) {
  return (
    <span
      className={`icon icon-${size}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // Our own files from the Design System's export, not user content.
      dangerouslySetInnerHTML={{ __html: icons[name] ?? "" }}
    />
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="spinner" role={label ? "img" : undefined} aria-label={label}>
      <Icon name="spinner" />
    </span>
  );
}
