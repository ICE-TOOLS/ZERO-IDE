const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(require('electron').app.getPath('userData'), 'projects.db');

// Connect to the database (it will be created if it doesn't exist)
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        // Create a table to store recent folder paths
        db.run(`CREATE TABLE IF NOT EXISTS recent_projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            path TEXT NOT NULL UNIQUE,
            last_opened TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);
    }
});

// Function to add a recently opened folder
function addRecentProject(folderPath) {
    const sql = `INSERT OR REPLACE INTO recent_projects (path, last_opened) VALUES (?, CURRENT_TIMESTAMP)`;
    db.run(sql, [folderPath], (err) => {
        if (err) {
            return console.error(err.message);
        }
        console.log(`Added/updated project: ${folderPath}`);
    });
}

// Function to get all recent projects
function getRecentProjects(callback) {
    const sql = `SELECT path FROM recent_projects ORDER BY last_opened DESC`;
    db.all(sql, [], (err, rows) => {
        if (err) {
            return console.error(err.message);
        }
        callback(rows);
    });
}


module.exports = {
    addRecentProject,
    getRecentProjects
};