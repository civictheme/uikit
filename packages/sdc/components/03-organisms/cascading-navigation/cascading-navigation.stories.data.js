const link = (title, below = [], options = {}) => ({
  title,
  url: `https://example.com/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  in_active_trail: false,
  is_expanded: false,
  below,
  ...options,
});

const items = () => [
  link('Benefits and payments', [
    link('Families and children', [
      link('Child care subsidy', [
        link('Eligibility'),
        link('How to claim'),
        link('Rates'),
      ]),
      link('Family tax benefit', [
        link('Part A'),
        link('Part B'),
      ]),
      link('Parental leave pay'),
    ]),
    link('Older Australians', [
      link('Age pension', [
        link('Who can get it'),
        link('Income and assets tests'),
      ]),
      link('Pension supplement'),
    ]),
    link('Disability and carers', [
      link('Carer payment'),
      link('Carer allowance'),
      link('Disability support pension'),
    ]),
    link('Students and trainees'),
  ]),
  link('Housing support', [
    link('Rent assistance', [
      link('Eligibility'),
      link('Rates'),
    ]),
    link('Homelessness services'),
    link('Social housing'),
  ]),
  link('Communities', [
    link('Volunteering'),
    link('Grants and funding', [
      link('Open grants'),
      link('Closed grants'),
    ]),
  ]),
  link('About us'),
  link('Contact us'),
];

export default {
  args: (theme = 'light', options = {}) => ({
    theme,
    menu_id: 'cascading-navigation',
    levels: 3,
    close_text: 'Close',
    items: items(),
    modifier_class: '',
    ...options,
  }),
  items,
};
