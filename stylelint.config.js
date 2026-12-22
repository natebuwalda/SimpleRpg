export default {
  extends: ['stylelint-config-recommended'],
  rules: {
    // Screens reuse class names in independent UI regions with different nesting.
    'no-descending-specificity': null,
  },
};
