import React from 'react';

export function Breakdown({ counts, order }) {
  return (
    <span className="al-breakdown">
      {order.filter((k) => counts[k]).map((k) => <span key={k}><b>{counts[k]}</b> {k.toLowerCase()}</span>)}
    </span>
  );
}
