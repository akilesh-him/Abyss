import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement>;

export function CheckIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M5 12.5l4.2 4.2L19 6.8" />
    </svg>
  );
}

export function CheckCircleIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.4l2.6 2.6L16.4 9" strokeWidth="2.2" />
    </svg>
  );
}

export function ListIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...props}>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  );
}

export function ArrowDownIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 4v15M6 13.5L12 19.5l6-6" />
    </svg>
  );
}

export function ChevronRightIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9.5 6l6 6-6 6" />
    </svg>
  );
}

export function StarIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8L12 3.5z" />
    </svg>
  );
}

export function CloseIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function ArrowRightIcon(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4.5 12h14M13 6.5l5.5 5.5L13 17.5" />
    </svg>
  );
}

export function LogoMark() {
  return (
    <div className="grid h-12 w-12 place-items-center rounded-[15px] bg-mint shadow-[0_8px_20px_-8px_rgba(30,77,59,.9)]">
      <div className="grid grid-cols-3 gap-[3px]">
        {Array.from({ length: 9 }).map((_, index) => (
          <span
            key={index}
            className={
              "h-[4px] w-[4px] rounded-full " +
              (index === 4 ? "bg-[#a8e6c6]" : "bg-[#6bbf98]")
            }
          />
        ))}
      </div>
    </div>
  );
}
