/* stopup — inference side of the classifier.
 *
 * The model is logistic regression over the feature vector. Training happens in
 * the service worker (background/service-worker.js) from the examples you
 * generate by correcting it; here we only score and explain.
 */
(() => {
  const S = globalThis.STOPUP;

  S.model = { weights: { ...S.DEFAULT_WEIGHTS }, bias: S.DEFAULT_BIAS };

  const sigmoid = (z) => 1 / (1 + Math.exp(-z));

  S.score = (features) => {
    const w = S.model.weights || {};
    let z = typeof S.model.bias === 'number' ? S.model.bias : S.DEFAULT_BIAS;
    for (const name of S.FEATURE_NAMES) {
      const weight = typeof w[name] === 'number' ? w[name] : S.DEFAULT_WEIGHTS[name] || 0;
      z += weight * (features[name] || 0);
    }
    return { p: sigmoid(z), z };
  };

  /** Top contributions, so every block can say *why* in plain words. */
  S.explain = (features, limit = 4) => {
    const w = S.model.weights || {};
    const parts = [];
    for (const name of S.FEATURE_NAMES) {
      const value = features[name] || 0;
      if (!value) continue;
      const weight = typeof w[name] === 'number' ? w[name] : S.DEFAULT_WEIGHTS[name] || 0;
      const contribution = weight * value;
      if (Math.abs(contribution) < 0.15) continue;
      parts.push({ name, contribution, label: S.FEATURE_LABELS[name] || name });
    }
    parts.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
    return parts.slice(0, limit);
  };
})();
