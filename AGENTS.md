# Project Instructions

## Product Context

This application is part of an agentic workflow used in merger and acquisition diligence.

The workflow processes a CIM document, specifically the customer section that contains management's claims about customers.

The system will:

1. Read the customer section from the CIM document.
2. Extract the claims made by management.
3. Process those claims through multiple agent steps.
4. Verify those claims against supporting data room documents.
5. Use evidence such as customer contracts and notes from calls with customers.

The goal is not just to summarize the customer section. The goal is to test whether the claims are supported by the available evidence and to come up with early conclusion or red flags to be fed into IC memos or team catch-ups. 

## Code Style

Optimize for code that is easy to consume quickly.

Rules:

- Make the code skimmable.
- Don't break out into too many function, that's hard to read
- Prefer obvious names over clever names.
- Avoid cleverness.
- Use early returns.
- Minimize possible states by reducing number of arguments, remove or narrow any state
- Use discriminated unions to reduce number of states the code can be in
- Exhaustively handle any objects with multiple different types, fail on unknown type 
- Keep branching shallow.
- Keep data flow easy to follow.
- Don't make arguments optional if they are actually required
- Put domain intent in names and comments.
- Write comments only when they help a reader understand why something exists.
- Prefer simple control flow over compact code.

## Workflow Design

When adding agent steps:

- Keep each step narrow and explicit.
- Name each agent after its job.
- Keep prompts focused on one task.
- Define the input and output of each step clearly.
- Validate structured outputs with Zod.
- Preserve traceability from a management claim to the evidence used to verify it.
- Prefer deterministic intermediate data structures over free-form text when possible.

## Document Inputs

Expect document inputs such as:

- SIEM customer section documents
- customer contracts
- call notes with customers
- supporting diligence files from the data room

Code should make it obvious which files are source claims, which files are evidence, and which step is responsible for comparing them.
