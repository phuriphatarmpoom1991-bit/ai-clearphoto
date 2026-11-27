import React from 'react';

interface HighlightedTextProps {
  text: string;
  terms: string[];
  className?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  terms,
  className = '',
}) => {
  const cleanTerms = Array.from(
    new Set(
      terms
        .map((t) => t.trim())
        .filter((t) => t.length >= 2),
    ),
  ).sort((a, b) => b.length - a.length);

  if (!text || cleanTerms.length === 0) {
    return <span className={className}>{text}</span>;
  }

  const pattern = new RegExp(`(${cleanTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);

  return (
    <span className={className}>
      {parts.map((part, index) => {
        const isMatch = cleanTerms.some(
          (term) => part.toLowerCase() === term.toLowerCase(),
        );
        if (isMatch) {
          return (
            <mark
              key={index}
              className="rounded-xs bg-amber-200/85 px-0.5 text-slate-950 dark:bg-amber-400/30 dark:text-amber-100"
            >
              {part}
            </mark>
          );
        }
        return <React.Fragment key={index}>{part}</React.Fragment>;
      })}
    </span>
  );
};
