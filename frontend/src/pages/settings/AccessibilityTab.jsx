import { A11yPanel } from '../../components/shell/A11yPanel.jsx';

export function AccessibilityTab({ a11y, setA11y }) {
  return (
<section className="us-card us-a11y-embed">
              <header className="us-card__head">
                <h2 className="us-card__title">Accessibility</h2>
                <p className="us-card__desc">
                  These settings apply in this browser and sync with the accessibility menu in the header.
                </p>
              </header>
              <div className="us-card__body">
                <A11yPanel settings={a11y} onChange={setA11y} onClose={() => {}} />
              </div>
            </section>
  );
}
