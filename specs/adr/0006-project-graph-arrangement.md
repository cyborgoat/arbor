# Project graph arrangement

Arbor computes a radial layout in a bundled Web Worker when the learner chooses **Arrange graph**. The topic sits at the center and each ring holds questions one link farther away. Disconnected groups go beyond the connected questions. Prerequisite arrows preserve their learning direction and use the space between rings to pass around cards. Related links remain dashed.

SQLite saves the arranged coordinates and prerequisite routes in one project-scoped transaction after validating that the source layout and prerequisite links still match. A manual move or change to the project's nodes or prerequisite links clears saved routes for that project. React Flow draws live paths until the learner arranges again. Reopening reads the saved layout and requires no layout calculation or network access.
