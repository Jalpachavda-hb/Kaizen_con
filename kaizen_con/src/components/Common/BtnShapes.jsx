import React from 'react';

/**
 * Hover shape drop used on every call-to-action button.
 *
 * Usage: add the `kz-btn-fx` class to the button / link and put
 * <BtnShapes /> as its first child. Styles live in Global.css.
 * Add `kz-btn-fx--plum` when the button stays light on hover, so the
 * shapes are drawn in plum instead of white.
 */
const BtnShapes = () => (
  <span className="kz-btn-shapes" aria-hidden="true">
    <span className="kz-shape kz-shape--hex on-floor" />
    <span className="kz-shape kz-shape--tri on-text" />
    <span className="kz-shape kz-shape--circle on-text" />
    <span className="kz-shape kz-shape--rect on-floor" />
    <span className="kz-shape kz-shape--tri on-floor" />
  </span>
);

export default BtnShapes;
