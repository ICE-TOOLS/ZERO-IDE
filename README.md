# ZERO-IDE
[![Ask DeepWiki](https://devin.ai/assets/askdeepwiki.png)](https://deepwiki.com/ICE-TOOLS/ZERO-IDE)

ZERO-IDE is an AI-native integrated development environment built on Electron and Monaco Editor. It empowers developers to edit code using natural language by interacting with a local AI agent. Mention files in a chat panel, describe your desired changes, and review the AI's suggestions in a diff view before applying them directly to your codebase.

## Key Features

*   **AI-Powered Code Editing**: Interact with a chat-based AI to perform code modifications, additions, and refactors.
*   **Context-Aware File Mentions**: Use `@` to mention files in your project, providing the AI with the necessary context to perform edits.
*   **Interactive Diff Viewer**: Safely review AI-generated code changes in a side-by-side diff modal before accepting or rejecting them.
*   **Familiar VS Code-like UI**: A modern and intuitive interface featuring a file explorer, editor tabs, and a status bar, powered by the Monaco Editor.
*   **Local First AI**: Connects to a local Ollama instance for enhanced privacy, security, and offline functionality.
*   **Project Management**: Remembers and provides quick access to recently opened projects.

## Core Technologies

*   **Framework**: [Electron](https://www.electronjs.org/)
*   **Editor**: [Monaco Editor](https://microsoft.github.io/monaco-editor/)
*   **AI Backend**: [Ollama](https://ollama.com/) (Tested with `mistral-nemo`)
*   **UI**: HTML5, CSS3, Vanilla JavaScript
*   **Database**: [SQLite3](https://www.sqlite.org/index.html) for recent project management
*   **Bundler**: [Webpack](https://webpack.js.org/)

## Getting Started

### Prerequisites

1.  **Node.js and npm**: Ensure you have Node.js (which includes npm) installed. You can download it from [nodejs.org](https://nodejs.org/).
2.  **Ollama**: Install and run Ollama on your local machine. Follow the instructions at [ollama.com](https://ollama.com/).
3.  **AI Model**: Pull a suitable model for code generation. This IDE is configured to use `mistral-nemo:latest`.

    ```sh
    ollama pull mistral-nemo
    ```

### Installation and Launch

1.  **Clone the repository:**
    ```sh
    git clone https://github.com/ICE-TOOLS/ZERO-IDE.git
    cd ZERO-IDE
    ```
2.  **Install dependencies:**
    ```sh
    npm install
    ```
3.  **Start the application:**
    This command first builds the application using Webpack and then launches it with Electron.
    ```sh
    npm start
    ```
    *Ensure your Ollama application is running in the background before starting.*

## How to Use

1.  **Open a Folder**: Launch the IDE and open your project folder via the `File > Open Folder...` menu.
2.  **Navigate Files**: The file explorer on the left will populate with your project's directory structure. Click on a file to open it in the editor.
3.  **Open the Chat Panel**: Click the comment discussion icon (<i class="codicon codicon-comment-discussion"></i>) in the activity bar to open the **BUILDER CHAT** panel.
4.  **Make a Request**: In the chat input, describe the change you want to make. Mention the relevant file(s) by typing `@` followed by the file name (e.g., `In @renderer.js, refactor the handleSendMessage function to be more concise.`).
5.  **Review the Diff**: The AI will process your request and present the proposed changes in a diff modal. The original code is on the left, and the AI's suggested new code is on the right.
6.  **Accept or Reject**:
    *   Click **Accept Changes** to apply the edit directly to your file.
    *   Click **Reject** to close the modal and discard the changes.

## Project Structure

*   `main.js`: The Electron main process entry point. It manages the application lifecycle, `BrowserWindow`, and native OS interactions like the file dialog.
*   `renderer.js`: The primary script for the renderer process (the frontend). It handles all UI logic, Monaco Editor setup, chat functionality, and communication with the Ollama API.
*   `preload.js`: A script that runs before the web page is loaded into the browser window, used to bridge the gap between Node.js and the renderer process.
*   `index.html`: The main HTML file that defines the structure of the IDE interface.
*   `styles.css`: Contains all the CSS for styling the application, mimicking a modern IDE look and feel.
*   `database.js`: Manages the SQLite database connection and provides functions for adding and retrieving recent project paths.
*   `prompt.txt`: The system prompt fed to the AI. It contains critical instructions on how to behave as a file-editing agent and how to use the `edit_code` tool.
*   `package.json`: Defines project metadata, scripts (`start`, `build`), and dependencies.
*   `webpack.config.js`: Configuration for Webpack to bundle the renderer's JavaScript, CSS, and related assets into the `dist` directory.
