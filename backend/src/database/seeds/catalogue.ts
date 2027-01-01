/** [question, options, index of the correct option] */
type Question = [string, string[], number];

export const DEMO_CATALOGUE: Record<string, Record<string, Question[]>> = {
  'Web Development': {
    React: [
      [
        'Which hook keeps a value between renders and updates the screen?',
        ['useRef', 'useState', 'useId', 'useContext'],
        1,
      ],
      [
        'What does React use to match list items between renders?',
        ['The key prop', 'The index of the parent', 'The class name', 'The ref prop'],
        0,
      ],
      [
        'When does an effect with an empty dependency list run?',
        ['On every render', 'Before the first render', 'After the first render', 'Never'],
        2,
      ],
      [
        'How does a parent pass data to a child component?',
        ['With state', 'With props', 'With effects', 'With keys'],
        1,
      ],
    ],
    NestJS: [
      [
        'Which decorator marks a class that can be injected?',
        ['@Body()', '@Get()', '@Param()', '@Injectable()'],
        3,
      ],
      [
        'What decides whether a request may continue to its handler?',
        ['A guard', 'A provider', 'An entity', 'A filter'],
        0,
      ],
      [
        'What does a pipe usually do?',
        ['Opens a database', 'Validates or converts input', 'Sends e-mail', 'Starts the server'],
        1,
      ],
    ],
    PostgreSQL: [
      [
        'Which statement shows the plan of a query?',
        ['DESCRIBE', 'SHOW', 'EXPLAIN', 'ANALYSE TABLE'],
        2,
      ],
      [
        'What does ROLLBACK do?',
        ['Saves a transaction', 'Undoes a transaction', 'Deletes a table', 'Restarts the server'],
        1,
      ],
      [
        'Which join keeps left rows that have no match?',
        ['INNER JOIN', 'CROSS JOIN', 'NATURAL JOIN', 'LEFT JOIN'],
        3,
      ],
    ],
  },
  Design: {
    Figma: [
      [
        'What keeps many copies of an element the same?',
        ['A component', 'A group', 'A slice', 'A grid'],
        0,
      ],
      [
        'What arranges items automatically when their size changes?',
        ['Masks', 'Auto layout', 'Vector networks', 'Plugins'],
        1,
      ],
      [
        'What is a prototype used for?',
        ['Storing fonts', 'Exporting code', 'Showing how screens connect', 'Editing photos'],
        2,
      ],
    ],
    Illustration: [],
  },
  'Writing and Translation': { 'Bangla Translation': [], 'Content Writing': [] },
  Data: {
    Python: [
      ['Which type cannot be changed after creation?', ['list', 'dict', 'set', 'tuple'], 3],
      ['What does len([1, 2, 3]) return?', ['2', '3', '4', 'An error'], 1],
      ['Which keyword defines a function?', ['def', 'func', 'lambda:', 'fn'], 0],
    ],
    'Data Entry': [],
  },
};
