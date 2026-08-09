# 🌸 Luna - Premium Menstrual Cycle Tracker & AI Health Assistant

Luna is a modern, privacy-focused, offline-first Single-Page Application (SPA) designed to empower users with precise cycle predictions and personalized health recommendations. 

The application is built using a clean, vanilla web technology stack with zero external library dependencies, guaranteeing maximum page speed and absolute user data privacy (all data stays strictly in browser `localStorage`).

---

## 🛠️ Technology Stack & Architecture

1. **Frontend Structure**: `HTML5` semantic structures for Single Page screens.
2. **Styling & Theme**: `CSS3` HSL color palettes, custom gradients, dark mode variables, glassmorphic card grids, 3D perspective transformations, and smooth 60fps micro-animations.
3. **Logic Engine**: `ES6+ JavaScript` governing calculations, custom SVG chart generation, local database operations, and chatbot rules-matching pipelines.
4. **Data Storage**: `localStorage` JSON strings storing logs and cycle parameter profiles locally on the user's machine.

---

## 🔮 Key Features Implemented

* **3D Flipping Status Card**: Displays current cycle day/phases on the front, and conception probabilities on the back. Toggles dynamically with a Y-axis 3D flip card rotation when goals change, with mouse-tilt perspective hover interactions.
* **Hormone & Phase Explorer**: A draggable slider simulating Estrogen, Progesterone, and LH surges across the cycle days using medical-grade math curves.
* **Luna AI Health Guide (Chatbot)**: An interactive conversation tool providing symptom tips, period diets, and phase recommendations with typewriter delay rendering.
* **Month-to-Month Calendar Tracker**: Fully responsive month grids color-coded by active phase, allowing anytime logging, editing, and deleting of health records.
* **Custom SVG Data Visualizations**: A custom analytics engine generating line graphs for cycle length fluctuations, progress bars for symptom frequencies, and mood correlation tables.
* **Cycle Averages Database**: Interactive tables listing recorded cycles and predictions for the next 3 months.
* **Widescreen Desktop Adaptive Grid**: Automatically spans layouts into 3 column panes on laptop viewports (Sidebar tab frame) while collapsing into a mobile-friendly bottom tab bar on mobile screens.
* **Exports & Sharing**: Fast CSV tabular downloads, printable doctor reports, and scannable doctor sharing QR codes.

---

## 📁 File Structure

Your project folder contains the following core files:
```text
menstrual-cycle-tracker/
├── index.html   # Main SPA DOM structure, icons, overlays, and logging modal
├── styles.css   # Theme colors, dark mode adjustments, 3D animations, and layout grids
├── app.js       # Database logs management, prediction engines, and UI renderers
└── README.md    # Project overview and developer setup guide (This File)
```

---

## 💻 How to Open and Run in VS Code

Follow these simple steps to explore or edit the codebase inside VS Code:

### Step 1: Open the Project in VS Code
1. Open **Visual Studio Code**.
2. Click **File** on the top menu bar, then select **Open Folder...** (or press `Ctrl+K Ctrl+O`).
3. Copy and paste the absolute path below into the folder selector and click **Select Folder**:
   ```text
   C:\Users\deepi\.gemini\antigravity\scratch\menstrual-cycle-tracker
   ```

### Step 2: Running Locally (Recommended Extension)
To run the webpage locally with live reloading:
1. In VS Code, open the Extensions tab on the left sidebar (or press `Ctrl+Shift+X`).
2. Search for **Live Server** (by Ritwick Dey) and click **Install**.
3. Once installed, open `index.html`, right-click inside the editor panel, and select **Open with Live Server**.
4. The site will automatically open in your default browser at `http://127.0.0.1:5500/index.html`.

### Step 3: Command Line CLI Startup
Alternatively, you can serve the site from your terminal:
1. Open a terminal in VS Code (`Ctrl+``).
2. Run the Python server command:
   ```bash
   python -m http.server 8000
   ```
3. Open your browser and navigate to `http://localhost:8000`.
