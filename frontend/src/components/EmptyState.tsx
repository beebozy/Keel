import type { ReactNode } from 'react';

type Props = {
  title: string;
  body: string;
  children?: ReactNode;
};

export function EmptyState({ title, body, children }: Props) {
  return (
    <section className="emptyState" aria-label={title}>
      <div className="emptyRule" aria-hidden="true" />
      <h3>{title}</h3>
      <p>{body}</p>
      {children ? <div className="emptyAction">{children}</div> : null}
    </section>
  );
}
