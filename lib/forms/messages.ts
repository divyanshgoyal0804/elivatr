/**
 * System feedback for the forms. The live Elementor forms store no custom messages in the snapshot
 * (only framework defaults), so these are minimal neutral status texts, not site copy.
 */
export const FORM_MESSAGES = {
  success: "Thank you. Your message has been sent.",
  failure: "Your message could not be sent. Please try again later.",
  notConfigured: "This form is not available right now. Please use the contact details on this page.",
  tooFast: "That was submitted too quickly. Please check the form and send it again.",
  expired: "This form has expired. Please send it again.",
  rateLimited: "Too many submissions. Please try again later.",
  invalid: "Please correct the highlighted fields.",
} as const;
