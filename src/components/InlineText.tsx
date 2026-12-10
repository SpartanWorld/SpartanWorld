import { useState } from 'react';

/** Текст, який змінюється подвійним натисканням (або Enter); Esc — скасувати. */
export function InlineText({
  value,
  placeholder = 'Без назви',
  onSave,
  className = '',
  label,
}: {
  value: string;
  placeholder?: string;
  onSave: (text: string) => void;
  className?: string;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  if (editing) {
    const commit = () => {
      setEditing(false);
      const t = text.trim();
      if (t !== value.trim()) onSave(t);
    };
    return (
      <input
        className={`inline-text-input ${className}`}
        autoFocus
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <span
      className={`inline-text ${className}`}
      role="button"
      tabIndex={0}
      title="Двічі натисніть, щоб перейменувати"
      onDoubleClick={(e) => {
        e.stopPropagation();
        setText(value);
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          setText(value);
          setEditing(true);
        }
      }}
    >
      {value || placeholder}
    </span>
  );
}
