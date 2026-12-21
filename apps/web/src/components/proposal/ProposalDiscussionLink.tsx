export function ProposalDiscussionLink({
  href,
  className,
}: {
  href: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className={className}
    >
      Join discussion
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
