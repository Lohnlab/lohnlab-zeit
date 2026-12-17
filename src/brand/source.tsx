import { SOURCE_CODE_URL } from "./links";

/** One link to the MIT source, for footers and the account menu. */
export function SourceCodeLink({ className }: { className?: string }) {
  return (
    <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer" className={className}>
      Source code (MIT)
    </a>
  );
}
