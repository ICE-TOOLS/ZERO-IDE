import * as monaco from 'monaco-editor';
import './styles.css';
import { marked } from 'marked';
import hljs from 'highlight.js';
import 'highlight.js/styles/vs2015.css';

const { ipcRenderer, clipboard } = require('electron');
const fs = require('fs').promises;
const path = require('path');

// --- Global State ---
let editor, diffEditor;
let projectRootPath = '', projectFilePaths = [], systemPrompt = '', conversationHistory = [];

// --- Monaco Editor Worker Setup ---
(function () {
    const getWorkerUrl = (moduleId, label) => {
        if (label === 'json') return './json.worker.bundle.js';
        if (label === 'css' || label === 'scss' || label === 'less') return './css.worker.bundle.js';
        if (label === 'html' || label === 'handlebars' || label === 'razor') return './html.worker.bundle.js';
        if (label === 'typescript' || label === 'javascript') return './ts.worker.bundle.js';
        return './editor.worker.bundle.js';
    };
    self.MonacoEnvironment = { getWorkerUrl };
})();

// --- Configure Marked to use Highlight.js ---
marked.setOptions({
    highlight: function(code, lang) {
        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
        return hljs.highlight(code, { language }).value;
    },
    langPrefix: 'hljs language-',
});

// --- Main Application Logic ---
document.addEventListener('DOMContentLoaded', async () => {
    // --- Element References ---
    const editorContainer = document.getElementById('editor-container');
    const sidebar = document.querySelector('.sidebar');
    const resizer = document.getElementById('resizer');
    const rightPanel = document.querySelector('.right-panel');
    const rightResizer = document.getElementById('right-resizer');
    const fileMenu = document.getElementById('file-menu-item');
    const dropdown = document.getElementById('file-menu-dropdown');
    const openFolderBtn = document.getElementById('open-folder');
    const lineColStatus = document.getElementById('line-col-status');
    const chatIcon = document.getElementById('chat-icon');
    const chatInput = document.getElementById('chat-input');
    const chatSendBtn = document.getElementById('chat-send-btn');
    const chatMessages = document.querySelector('.chat-messages');
    const mentionSuggestions = document.getElementById('mention-suggestions');
    const diffModalOverlay = document.getElementById('diff-modal-overlay');
    const diffContainer = document.getElementById('diff-container');
    const diffFilePath = document.getElementById('diff-file-path');
    const acceptChangesBtn = document.getElementById('accept-changes');
    const rejectChangesBtn = document.getElementById('reject-changes');

    // --- Initializations ---
    try {
        const possiblePath = path.join(__dirname, '..', 'prompt.txt');
        try { systemPrompt = await fs.readFile(possiblePath, 'utf8'); }
        catch (devError) { systemPrompt = await fs.readFile(path.join(__dirname, 'prompt.txt'), 'utf8'); }
    } catch (error) { console.error("Could not load prompt.txt.", error); systemPrompt = "You are a helpful assistant."; }

    editor = monaco.editor.create(editorContainer, {
        value: `// Welcome to Zero IDE!`, language: 'javascript', theme: 'vs-dark', automaticLayout: true,
    });
    diffEditor = monaco.editor.createDiffEditor(diffContainer, {
        theme: 'vs-dark', readOnly: false, automaticLayout: true
    });
    editor.onDidChangeCursorPosition(e => { lineColStatus.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`; });

    // --- UI Logic (Sidebars, Toggles, etc.) ---
    resizer.addEventListener('mousedown', () => { document.addEventListener('mousemove', resizeSidebar); document.addEventListener('mouseup', () => document.removeEventListener('mousemove', resizeSidebar)); });
    function resizeSidebar(e) { if (e.clientX > 150 && e.clientX < 500) sidebar.style.width = `${e.clientX}px`; }
    window.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.toLowerCase() === 'b') { sidebar.classList.toggle('sidebar-hidden'); resizer.classList.toggle('sidebar-hidden'); } });
    chatIcon.addEventListener('click', () => { rightPanel.classList.toggle('panel-hidden'); rightResizer.classList.toggle('panel-hidden'); });
    rightResizer.addEventListener('mousedown', () => { document.addEventListener('mousemove', resizeRightPanel); document.addEventListener('mouseup', () => document.removeEventListener('mousemove', resizeRightPanel)); });
    function resizeRightPanel(e) { const newWidth = window.innerWidth - e.clientX; if (newWidth > 200 && newWidth < 600) rightPanel.style.width = `${newWidth}px`; }

    // --- AI Chat, Mention, and Tool Use Logic ---
    const handleSendMessage = async () => {
        const userMessageNodes = Array.from(chatInput.childNodes);
        let userPromptText = ''; const mentionedFilePaths = [];
        userMessageNodes.forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) { userPromptText += node.textContent; }
            else if (node.tagName === 'SPAN' && node.classList.contains('mention-pill')) {
                userPromptText += node.textContent; mentionedFilePaths.push(node.getAttribute('data-path'));
            }
        });
        const trimmedUserPrompt = userPromptText.trim();
        if (trimmedUserPrompt === '' && mentionedFilePaths.length === 0) return;

        appendMessage(trimmedUserPrompt, 'user');
        chatInput.innerHTML = '';
        
        chatInput.setAttribute('contenteditable', 'false');
        chatInput.style.opacity = '0.5';
        const thinkingMessage = appendMessage("Thinking...", 'bot');

        let fileContext = '';
        for (const relativePath of mentionedFilePaths) {
            const absolutePath = path.join(projectRootPath, relativePath);
            try {
                const content = await fs.readFile(absolutePath, 'utf8');
                fileContext += `file location : ${path.dirname(relativePath)}\nfile name: ${path.basename(relativePath)}\ncode :\n${content}\n######\n`;
            } catch (err) { fileContext += `[Error: Could not read file ${relativePath}]\n######\n`; }
        }
        const finalPromptToAI = `${fileContext}prompt : ${trimmedUserPrompt}`;
        conversationHistory.push({ role: 'user', content: finalPromptToAI });
        
        await getOllamaResponse(thinkingMessage);

        chatInput.setAttribute('contenteditable', 'true');
        chatInput.style.opacity = '1';
        chatInput.focus();
    };

    async function getOllamaResponse(botMessageElement) {
        try {
            const response = await fetch('http://localhost:11434/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: "mistral-nemo:latest",
                    messages: conversationHistory,
                    system: systemPrompt,
                    stream: true,
                    options: { stop: [] }
                })
            });
            if (!response.ok) throw new Error(`Ollama API error: ${response.statusText}`);

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let fullResponse = '';
            botMessageElement.innerHTML = '';

            while (true) {
                const { done, value } = await reader.read(); if (done) break;
                const chunk = decoder.decode(value);
                const lines = chunk.split('\n').filter(line => line.trim() !== '');
                for (const line of lines) {
                    const parsed = JSON.parse(line);
                    if (parsed.message && parsed.message.content) {
                        fullResponse += parsed.message.content;
                        const conversationalPart = fullResponse.split("TOOL_CALL:")[0];
                        botMessageElement.innerHTML = marked.parse(conversationalPart);
                        chatMessages.scrollTop = chatMessages.scrollHeight;
                    }
                }
            }
            conversationHistory.push({ role: 'assistant', content: fullResponse });

            if (fullResponse.includes("TOOL_CALL:")) {
                const toolCallMatch = fullResponse.match(/TOOL_CALL:\s*({.*})/s);
                if (toolCallMatch && toolCallMatch[1]) {
                    try {
                        const toolJson = JSON.parse(toolCallMatch[1]);
                        botMessageElement.innerHTML = marked.parse(fullResponse.split("TOOL_CALL:")[0].trim());
                        if (toolJson.tool_name === 'edit_code') { await displayDiffModal(toolJson); }
                    } catch (e) { console.error("Failed to parse tool JSON:", e); botMessageElement.innerHTML += "<p><em>(AI returned a malformed tool command.)</em></p>"; }
                }
            } else {
                addCopyButtonsToCodeBlocks(botMessageElement);
            }
        } catch (error) {
            console.error("Ollama connection error:", error);
            botMessageElement.textContent = "Error: Could not connect to Zero IDE AI. Is Ollama running?";
        }
    }

    function appendMessage(text, sender) { const messageElement = document.createElement('div'); messageElement.classList.add('message', `${sender}-message`); if (sender === 'user') { messageElement.textContent = text; } else { messageElement.innerHTML = marked.parse(text); } chatMessages.appendChild(messageElement); chatMessages.scrollTop = chatMessages.scrollHeight; return messageElement; }
    function addCopyButtonsToCodeBlocks(container) { container.querySelectorAll('pre').forEach(pre => { if (pre.querySelector('code')) { const btn = document.createElement('button'); btn.className = 'copy-code-btn'; btn.innerHTML = '<i class="codicon codicon-copy"></i> Copy'; btn.addEventListener('click', () => { clipboard.writeText(pre.querySelector('code').textContent); btn.innerHTML = '<i class="codicon codicon-check"></i> Copied!'; setTimeout(() => { btn.innerHTML = '<i class="codicon codicon-copy"></i> Copy'; }, 2000); }); pre.appendChild(btn); } }); }
    
    chatSendBtn.addEventListener('click', handleSendMessage);
    chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } });
    chatInput.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, clipboard.readText()); });
    chatInput.addEventListener('input', () => { const selection = window.getSelection(); if (!selection.rangeCount) return; const range = selection.getRangeAt(0); const textNode = range.startContainer; if (textNode.nodeType !== Node.TEXT_NODE) { hideSuggestions(); return; } const text = textNode.textContent.substring(0, range.startOffset); const mentionMatch = text.match(/@(\S*)$/); if (mentionMatch) { const searchTerm = mentionMatch[1].toLowerCase(); const filteredFiles = projectFilePaths.filter(f => f.name.toLowerCase().includes(searchTerm)); showSuggestions(filteredFiles); } else { hideSuggestions(); } });
    function showSuggestions(files) { if (files.length === 0) { hideSuggestions(); return; } mentionSuggestions.innerHTML = ''; files.slice(0, 10).forEach(file => { const item = document.createElement('div'); item.className = 'suggestion-item'; const relativePath = path.relative(projectRootPath, file.path); const dirName = path.dirname(relativePath); item.innerHTML = `<div class="suggestion-label"><i class="${getFileIconClass(file.name)}"></i><span>${file.name}</span></div><span class="suggestion-path">${dirName}</span>`; item.addEventListener('mousedown', (e) => { e.preventDefault(); insertMention(file); }); mentionSuggestions.appendChild(item); }); mentionSuggestions.classList.remove('suggestions-hidden'); }
    function hideSuggestions() { mentionSuggestions.classList.add('suggestions-hidden'); }
    function insertMention(file) { const pill = document.createElement('span'); pill.className = 'mention-pill'; pill.textContent = file.name; pill.setAttribute('data-path', path.relative(projectRootPath, file.path)); pill.setAttribute('contenteditable', 'false'); const sel = window.getSelection(); const range = sel.getRangeAt(0); const textNode = range.startContainer; const index = textNode.textContent.lastIndexOf('@'); const mentionRange = document.createRange(); mentionRange.setStart(textNode, index); mentionRange.setEnd(textNode, range.endOffset); mentionRange.deleteContents(); mentionRange.insertNode(pill); const space = document.createTextNode('\u00A0'); range.setStartAfter(pill); range.insertNode(space); range.setStartAfter(space); range.collapse(true); sel.removeAllRanges(); sel.addRange(range); hideSuggestions(); }

    // --- Diff Modal Logic ---
    async function displayDiffModal(cmd) {
        const { file_path, start_line, end_line, new_code } = cmd; const absolutePath = path.join(projectRootPath, file_path);
        try {
            const originalContent = await fs.readFile(absolutePath, 'utf8'); const originalLines = originalContent.split('\n');
            const originalBlock = originalLines.slice(start_line - 1, end_line).join('\n');
            diffEditor.setModel({ original: monaco.editor.createModel(originalBlock), modified: monaco.editor.createModel(new_code) });
            diffFilePath.textContent = file_path;
            acceptChangesBtn.onclick = () => applyChanges(absolutePath, originalLines, start_line, end_line, new_code);
            rejectChangesBtn.onclick = () => closeModal();
            diffModalOverlay.classList.remove('modal-hidden'); diffEditor.layout();
        } catch (e) { console.error("Error creating diff:", e); }
    }
    async function applyChanges(filePath, originalLines, start, end, newCode) {
        originalLines.splice(start - 1, end - start + 1, ...newCode.split('\n'));
        const newFileContent = originalLines.join('\n');
        try {
            await fs.writeFile(filePath, newFileContent, 'utf8');
            if (editor.getModel()?.uri.fsPath.endsWith(filePath)) { editor.setValue(newFileContent); }
        } catch (e) { console.error("Error writing file:", e); }
        finally { closeModal(); }
    }
    function closeModal() { diffModalOverlay.classList.add('modal-hidden'); diffEditor.setModel({ original: null, modified: null }); acceptChangesBtn.onclick = null; rejectChangesBtn.onclick = null; }

    // --- Explorer & File Tree Logic ---
    const getAllFilesRecursive = async (dirPath) => { let files = []; try { const items = await fs.readdir(dirPath, { withFileTypes: true }); for (const item of items) { const fullPath = path.join(dirPath, item.name); if (item.isDirectory()) { if (item.name !== 'node_modules' && item.name !== '.git' && item.name !== 'dist') { files = files.concat(await getAllFilesRecursive(fullPath)); } } else { files.push({ name: item.name, path: fullPath }); } } } catch (err) { console.error("Error scanning directory:", err); } return files; };
    ipcRenderer.on('folder-selected', async (event, folderPath) => { projectRootPath = folderPath; conversationHistory = []; const fileList = document.querySelector('.file-list'); fileList.innerHTML = ''; const folderName = path.basename(folderPath); document.querySelector('.title-bar-center span').textContent = `${folderName} - zero-ide`; const root = createTreeElement(folderName, folderPath, true); fileList.appendChild(root); root.querySelector('.file-item').click(); projectFilePaths = await getAllFilesRecursive(folderPath); });
    fileMenu.addEventListener('click', (e) => { e.stopPropagation(); dropdown.style.display = 'block'; });
    window.addEventListener('click', () => { dropdown.style.display = 'none'; });
    openFolderBtn.addEventListener('click', () => ipcRenderer.send('open-folder-dialog'));

    // --- Helper Functions ---
    function getLanguageFromExtension(ext) { const map = { js: 'javascript', py: 'python' }; return map[ext] || ext; }
    function getFileIconClass(filename) { const ext = path.extname(filename).toLowerCase(); const name = filename.toLowerCase(); if (name.startsWith('.env')) return 'codicon codicon-lock'; if (name === 'dockerfile') return 'devicon-docker-plain colored'; switch (ext) { case '.js': return 'devicon-javascript-plain colored'; case '.py': return 'devicon-python-plain colored'; default: return 'codicon codicon-file'; } }
    function getFolderIconClass(foldername) { const name = foldername.toLowerCase(); if (name === '.github') return 'devicon-github-original'; if (name === '.git') return 'devicon-git-plain colored'; return 'codicon codicon-folder'; }
    function createTreeElement(name, itemPath, isDirectory) { const itemDiv = document.createElement('div'); itemDiv.classList.add('file-item-container'); const mainLine = document.createElement('div'); mainLine.classList.add('file-item'); itemDiv.appendChild(mainLine); const chevron = document.createElement('i'); const icon = document.createElement('i'); icon.classList.add('explorer-icon'); const itemName = document.createElement('span'); itemName.textContent = name; mainLine.appendChild(chevron); mainLine.appendChild(icon); mainLine.appendChild(itemName); if (isDirectory) { chevron.className = 'codicon codicon-chevron-right'; icon.classList.add(...getFolderIconClass(name).split(' ')); const childrenContainer = document.createElement('div'); childrenContainer.classList.add('children'); childrenContainer.style.display = 'none'; itemDiv.appendChild(childrenContainer); mainLine.addEventListener('click', async (e) => { e.stopPropagation(); const isHidden = childrenContainer.style.display === 'none'; childrenContainer.style.display = isHidden ? 'block' : 'none'; chevron.className = isHidden ? 'codicon codicon-chevron-down' : 'codicon codicon-chevron-right'; const baseIcon = getFolderIconClass(name); const finalIcon = baseIcon.includes('folder') ? (isHidden ? `${baseIcon}-opened` : baseIcon) : baseIcon; icon.className = 'explorer-icon ' + finalIcon; if (isHidden && childrenContainer.innerHTML === '') { try { const children = await fs.readdir(itemPath, { withFileTypes: true }); children.sort((a, b) => (a.isDirectory() === b.isDirectory()) ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1); children.forEach(child => { childrenContainer.appendChild(createTreeElement(child.name, path.join(itemPath, child.name), child.isDirectory())); }); } catch (err) { console.error('Could not read directory:', err); } } }); } else { chevron.className = 'codicon codicon-blank'; icon.classList.add(...getFileIconClass(name).split(' ')); mainLine.addEventListener('click', () => handleFileClick(itemPath)); } return itemDiv; }
});