type Props = {
  title: string;
  body: string;
};

export function EmptyState({ title, body }: Props) {
  return (
    <section className="emptyState" aria-label={title}>
      <div className="emptyRule" aria-hidden="true" />
      <h3>{title}</h3>
      <p>{body}</p>
    </section>
  );
}
