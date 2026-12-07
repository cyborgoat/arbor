# Project graph arrangement

Arbor computes a radial layout in a bundled Web Worker when the learner chooses **Arrange graph**. The topic is the initial center. Each ring holds questions one link farther from the current center, counting prerequisite and related links in either direction. Disconnected groups go beyond the connected questions. Prerequisite arrows preserve their learning direction and use the space between rings to pass around cards. Related links remain dashed. [Graph center decision](0007-graph-centers-and-node-attachments.md)

SQLite saves the arranged coordinates and prerequisite routes in one project-scoped transaction after validating that the source center, positions, and links still match. A manual move or change to the project's node membership or prerequisite links clears saved routes for that project. React Flow draws live paths until the learner arranges again. Reopening reads the saved layout and requires no layout calculation or network access.
