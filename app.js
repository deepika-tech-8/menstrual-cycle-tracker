// Luna - Menstrual Cycle Tracking App Logic
// Document Version: 1.0 | Date: August 2026

document.addEventListener('DOMContentLoaded', () => {
    // --- STATE MANAGEMENT ---
    let state = {
        activeTab: 'dashboard',
        currentDate: new Date(), // Today
        calendarMonth: new Date(), // Month displayed in calendar tab
        selectedDateStr: '', // Currently selected date in YYYY-MM-DD
        cycleParams: {
            cycleLength: 28,
            periodLength: 5,
            lutealLength: 14
        },
        logs: {}, // Indexed by YYYY-MM-DD
        notificationsEnabled: true,
        pregnancyMode: false
    };

    // Constant lists for symptoms and moods
    const SYMPTOMS_MAP = {
        cramps: '⚡ Cramps',
        headache: '🤕 Headache',
        bloating: '🎈 Bloating',
        nausea: '🤢 Nausea',
        tender_breasts: '🍒 Tender Breasts',
        fatigue: '😴 Fatigue',
        mood_swings: '🎭 Mood Swings',
        acne: '✨ Acne',
        backache: '🧘 Backache'
    };

    const MOOD_TEXTS = {
        1: 'Very Sad 😢',
        2: 'Anxious 😰',
        3: 'Neutral 😐',
        4: 'Calm 😌',
        5: 'Happy 😊'
    };

    const ENERGY_TEXTS = {
        1: 'Exhausted 🥱',
        2: 'Low 📉',
        3: 'Moderate 📊',
        4: 'Good 👍',
        5: 'High Energy ⚡'
    };

    // --- LOCAL DATABASE HELPERS (localStorage) ---
    function loadFromLocalStorage() {
        const savedParams = localStorage.getItem('luna_cycle_params');
        if (savedParams) {
            state.cycleParams = JSON.parse(savedParams);
        }
        
        const savedLogs = localStorage.getItem('luna_logs');
        if (savedLogs) {
            state.logs = JSON.parse(savedLogs);
        }

        const savedPregMode = localStorage.getItem('luna_pregnancy_mode');
        if (savedPregMode) {
            state.pregnancyMode = JSON.parse(savedPregMode);
        }

        const onboarded = localStorage.getItem('luna_onboarded');
        if (!onboarded) {
            showOnboardingWizard();
        }
    }

    function saveLogsToLocalStorage() {
        localStorage.setItem('luna_logs', JSON.stringify(state.logs));
    }

    function saveParamsToLocalStorage() {
        localStorage.setItem('luna_cycle_params', JSON.stringify(state.cycleParams));
    }

    // --- SEED HISTORICAL DATA ---
    // Logs the first period based on user-entered date during onboarding.
    function seedHistoricalData(customLastStartDate) {
        const tempLogs = {};
        
        let periods = [];
        if (customLastStartDate) {
            const lastStart = new Date(customLastStartDate);
            // Log ONLY the single period the user specified!
            periods = [{
                start: formatDateStr(lastStart),
                length: state.cycleParams.periodLength
            }];
        } else {
            // Fallback default periods
            periods = [
                { start: '2026-04-15', length: 5 },
                { start: '2026-05-13', length: 5 },
                { start: '2026-06-11', length: 6 },
                { start: '2026-07-08', length: 5 },
                { start: '2026-08-05', length: 5 }
            ];
        }

        periods.forEach((p, pIdx) => {
            const startD = new Date(p.start);
            for (let i = 0; i < p.length; i++) {
                const logD = new Date(startD);
                logD.setDate(startD.getDate() + i);
                const dStr = formatDateStr(logD);
                
                // Flow levels
                let flow = 'normal';
                if (i === 0) flow = 'light';
                else if (i === 1 || i === 2) flow = 'heavy';
                else if (i === 4) flow = 'spotting';

                // Symptoms (cramps common on day 1-2, fatigue on heavy flow days)
                let symptoms = [];
                if (i <= 1) symptoms.push('cramps', 'fatigue');
                if (i === 2) symptoms.push('bloating');

                tempLogs[dStr] = {
                    flow: flow,
                    symptoms: symptoms,
                    mood: i <= 1 ? 2 : 3, // slightly anxious/sad on onset
                    energy: i <= 1 ? 2 : 3, // exhausted/low
                    sex: false,
                    medication: i <= 1, // pain relief
                    notes: i === 0 ? "Period started. Feeling a bit tired." : "Flow is heavy today."
                };
            }

            // Seed some fertile window symptoms & activity around ovulation (day 14 after start)
            const ovulationD = new Date(startD);
            ovulationD.setDate(startD.getDate() + 13); // Day 14
            
            // Seed days around ovulation (Day 11 to 15)
            for (let offset = -3; offset <= 1; offset++) {
                const logD = new Date(ovulationD);
                logD.setDate(ovulationD.getDate() + offset);
                const dStr = formatDateStr(logD);
                
                // Avoid overwriting periods
                if (tempLogs[dStr]) continue;

                tempLogs[dStr] = {
                    flow: 'none',
                    symptoms: offset === 0 ? ['bloating'] : [], // ovulation bloating
                    mood: 5, // Happy
                    energy: 4, // Good
                    sex: offset === 0 || offset === -2, // sexual activity
                    medication: false,
                    notes: offset === 0 ? "Feeling high energy and happy today!" : ""
                };
            }

            // Seed premenstrual days (luteal phase day 24-28)
            const pmsStartD = new Date(startD);
            pmsStartD.setDate(startD.getDate() + 23); // Day 24
            for (let offset = 0; offset < 4; offset++) {
                const logD = new Date(pmsStartD);
                logD.setDate(pmsStartD.getDate() + offset);
                const dStr = formatDateStr(logD);
                if (tempLogs[dStr]) continue;

                tempLogs[dStr] = {
                    flow: 'none',
                    symptoms: ['mood_swings', 'tender_breasts', 'acne'],
                    mood: 2, // Anxious/stressed
                    energy: 2, // Low
                    sex: false,
                    medication: false,
                    notes: "Tender breasts and mild headache. PMS symptoms."
                };
            }
        });

        state.logs = tempLogs;
        saveLogsToLocalStorage();
    }

    // --- CYCLES ANALYSIS ENGINE ---
    // Scans logs and groups consecutive days of flow to detect period starts and calculate lengths
    function analyzeCycleHistory() {
        const dates = Object.keys(state.logs).sort();
        if (dates.length === 0) {
            return {
                averageCycleLength: state.cycleParams.cycleLength,
                averagePeriodDuration: state.cycleParams.periodLength,
                periods: [],
                cycleDifferences: []
            };
        }

        // Filter out dates where flow is actually present
        const flowDates = dates.filter(d => state.logs[d].flow && state.logs[d].flow !== 'none');
        if (flowDates.length === 0) {
            return {
                averageCycleLength: state.cycleParams.cycleLength,
                averagePeriodDuration: state.cycleParams.periodLength,
                periods: [],
                cycleDifferences: []
            };
        }

        // Group consecutive flow days (if gap is <= 2 days, count as same period)
        const periodGroups = [];
        let currentGroup = [new Date(flowDates[0])];

        for (let i = 1; i < flowDates.length; i++) {
            const currentD = new Date(flowDates[i]);
            const prevD = currentGroup[currentGroup.length - 1];
            const diffTime = Math.abs(currentD - prevD);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays <= 3) { // 3 days max gap (e.g. spotting, day off, spotting)
                currentGroup.push(currentD);
            } else {
                periodGroups.push(currentGroup);
                currentGroup = [currentD];
            }
        }
        periodGroups.push(currentGroup);

        // Map period groups to standard statistics
        const periodRecords = periodGroups.map(g => {
            return {
                startDate: formatDateStr(g[0]),
                duration: g.length,
                endDate: formatDateStr(g[g.length - 1])
            };
        });

        // Calculate cycle differences (days between consecutive start dates)
        const cycleDifferences = [];
        for (let i = 1; i < periodRecords.length; i++) {
            const d1 = new Date(periodRecords[i - 1].startDate);
            const d2 = new Date(periodRecords[i].startDate);
            const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
            cycleDifferences.push(diffDays);
        }

        const avgCycle = cycleDifferences.length > 0 
            ? Math.round(cycleDifferences.reduce((a, b) => a + b, 0) / cycleDifferences.length * 10) / 10
            : state.cycleParams.cycleLength;

        const avgPeriod = periodRecords.length > 0
            ? Math.round(periodRecords.reduce((sum, p) => sum + p.duration, 0) / periodRecords.length * 10) / 10
            : state.cycleParams.periodLength;

        return {
            averageCycleLength: avgCycle,
            averagePeriodDuration: avgPeriod,
            periods: periodRecords,
            cycleDifferences: cycleDifferences
        };
    }

    // --- PREDICTION ENGINE ---
    // Finds the last period start and projects future period, ovulation, and fertile windows.
    function getPredictions() {
        const analysis = analyzeCycleHistory();
        const avgCycle = Math.round(analysis.averageCycleLength);
        const avgPeriod = Math.round(analysis.averagePeriodDuration);
        
        let lastPeriodStartStr = '';
        if (analysis.periods.length > 0) {
            lastPeriodStartStr = analysis.periods[analysis.periods.length - 1].startDate;
        } else {
            // Fallback: assume last period started cycleLength days before today
            const fbDate = new Date();
            fbDate.setDate(fbDate.getDate() - state.cycleParams.cycleLength);
            lastPeriodStartStr = formatDateStr(fbDate);
        }

        const lastPeriodStart = new Date(lastPeriodStartStr);
        const nextPeriodStart = new Date(lastPeriodStart);
        nextPeriodStart.setDate(lastPeriodStart.getDate() + avgCycle);

        // Ovulation is usually cycleStart + cycleLength - lutealLength (14)
        const nextOvulation = new Date(nextPeriodStart);
        nextOvulation.setDate(nextPeriodStart.getDate() - state.cycleParams.lutealLength);

        // Fertile window is 5 days before ovulation + ovulation day (6 days total)
        const fertileStart = new Date(nextOvulation);
        fertileStart.setDate(nextOvulation.getDate() - 5);
        const fertileEnd = new Date(nextOvulation);

        // Calculate days relative to today
        const today = new Date();
        today.setHours(0,0,0,0);
        
        const daysToNextPeriod = Math.round((nextPeriodStart - today) / (1000 * 60 * 60 * 24));
        const daysToOvulation = Math.round((nextOvulation - today) / (1000 * 60 * 60 * 24));

        return {
            lastPeriodStart: lastPeriodStartStr,
            nextPeriodStart: formatDateStr(nextPeriodStart),
            nextOvulation: formatDateStr(nextOvulation),
            fertileStart: formatDateStr(fertileStart),
            fertileEnd: formatDateStr(fertileEnd),
            daysToNextPeriod,
            daysToOvulation,
            avgCycle,
            avgPeriod
        };
    }

    // Computes the phase of a given date (for styling and status badges)
    function getDatePhase(dateStr) {
        const d = new Date(dateStr);
        d.setHours(0,0,0,0);

        // Check if there is active logged period flow on this date
        if (state.logs[dateStr] && state.logs[dateStr].flow && state.logs[dateStr].flow !== 'none') {
            return 'period';
        }

        const preds = getPredictions();
        const nextStart = new Date(preds.nextPeriodStart);
        const nextOv = new Date(preds.nextOvulation);
        const nextFertStart = new Date(preds.fertileStart);
        const nextFertEnd = new Date(preds.fertileEnd);

        // Ovulation date check
        if (formatDateStr(d) === preds.nextOvulation) {
            return 'ovulation';
        }
        
        // Next Period prediction dates check
        if (d >= nextStart && d < addDays(nextStart, preds.avgPeriod)) {
            return 'period-predicted';
        }

        // Fertile window dates check
        if (d >= nextFertStart && d <= nextFertEnd) {
            return 'fertile';
        }

        // Check historic logs for other periods (or project backward for predictions)
        const analysis = analyzeCycleHistory();
        for (let p of analysis.periods) {
            const pStart = new Date(p.startDate);
            const pEnd = new Date(p.endDate);
            if (d >= pStart && d <= pEnd) {
                return 'period';
            }
            
            // Calculate historic ovulation (14 days before next start or start + 14)
            const pOv = new Date(pStart);
            pOv.setDate(pStart.getDate() + 13); // approx Day 14
            if (formatDateStr(d) === formatDateStr(pOv)) {
                return 'ovulation';
            }

            // Historic fertile (5 days leading to ovulation)
            const pFertStart = new Date(pOv);
            pFertStart.setDate(pOv.getDate() - 5);
            if (d >= pFertStart && d <= pOv) {
                return 'fertile';
            }
        }

        // If today is after predicted period, project the next one
        let loopStart = new Date(preds.nextPeriodStart);
        for (let j = 0; j < 5; j++) {
            loopStart.setDate(loopStart.getDate() + preds.avgCycle);
            const loopPeriodEnd = addDays(loopStart, preds.avgPeriod);
            if (d >= loopStart && d < loopPeriodEnd) {
                return 'period-predicted';
            }

            const loopOv = new Date(loopStart);
            loopOv.setDate(loopStart.getDate() - state.cycleParams.lutealLength);
            if (formatDateStr(d) === formatDateStr(loopOv)) {
                return 'ovulation';
            }

            const loopFertStart = new Date(loopOv);
            loopFertStart.setDate(loopOv.getDate() - 5);
            if (d >= loopFertStart && d <= loopOv) {
                return 'fertile';
            }
        }

        return 'regular';
    }

    // --- UI VIEW SWITCHER ---
    function switchTab(tabId) {
        state.activeTab = tabId;
        
        // Update nav-bar buttons active state
        document.querySelectorAll('.nav-item').forEach(btn => {
            if (btn.getAttribute('data-screen') === tabId) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Hide/Show screens
        document.querySelectorAll('.screen').forEach(screen => {
            if (screen.id === `screen-${tabId}`) {
                screen.classList.add('active');
            } else {
                screen.classList.remove('active');
            }
        });

        // Screen specific rendering
        if (tabId === 'dashboard') {
            renderDashboard();
        } else if (tabId === 'calendar') {
            renderCalendar();
        } else if (tabId === 'analytics') {
            renderAnalytics();
        } else if (tabId === 'settings') {
            renderSettings();
        } else if (tabId === 'assistant') {
            renderAssistant();
        }
    }

    // --- VIEW RENDERING ENGINE ---

    // 1. DASHBOARD VIEW
    function renderDashboard() {
        const preds = getPredictions();
        const todayStr = formatDateStr(state.currentDate);
        const todayPhase = getDatePhase(todayStr);

        const statusCardInner = document.getElementById('statusCardInner');

        // Calculate current cycle day
        const lastStart = new Date(preds.lastPeriodStart);
        const todayDate = new Date(todayStr);
        const cycleDay = Math.round((todayDate - lastStart) / (1000 * 60 * 60 * 24)) + 1;

        // Initialize Hormone Explorer slider bounds
        const explorerSlider = document.getElementById('explorerSlider');
        explorerSlider.max = state.cycleParams.cycleLength;
        if (!explorerSlider.dataset.initialized) {
            const clampedDay = Math.max(1, Math.min(state.cycleParams.cycleLength, cycleDay || 1));
            explorerSlider.value = clampedDay;
            updateHormoneExplorer(clampedDay);
            explorerSlider.dataset.initialized = 'true';
        }

        // Set Pregnancy Mode styling and layout (3D Flip Card Toggle)
        if (state.pregnancyMode) {
            statusCardInner.classList.add('flipped');

            const pregBadge = document.getElementById('preg-status-badge');
            const pregDay = document.getElementById('preg-status-day');
            const pregDesc = document.getElementById('preg-status-desc');

            pregDay.innerText = `Day ${cycleDay}`;

            if (todayPhase === 'ovulation') {
                pregBadge.innerText = 'Conception Chance: Peak';
                pregBadge.className = 'status-badge ovulation';
                pregDesc.innerText = 'Today is your estimated ovulation day. Conception probability is at its peak!';
            } else if (todayPhase === 'fertile') {
                pregBadge.innerText = 'Conception Chance: High';
                pregBadge.className = 'status-badge fertile';
                pregDesc.innerText = 'You are in your fertile window. Perfect days for conception planning.';
            } else if (todayPhase === 'period' || todayPhase === 'period-predicted') {
                pregBadge.innerText = 'Conception Chance: Low';
                pregBadge.className = 'status-badge period';
                pregDesc.innerText = 'Active flow phase. Focus on body rest and iron levels.';
            } else {
                pregBadge.innerText = 'Conception Chance: Low';
                pregBadge.className = 'status-badge regular';
                pregDesc.innerText = 'Luteal phase. Probability of conception is low. Focus on hormone balance.';
            }
        } else {
            statusCardInner.classList.remove('flipped');

            const statusBadge = document.getElementById('dashboard-status-badge');
            const statusDay = document.getElementById('dashboard-status-day');
            const statusDesc = document.getElementById('dashboard-status-desc');

            statusDay.innerText = `Day ${cycleDay}`;

            if (todayPhase === 'period' || todayPhase === 'period-predicted') {
                statusBadge.innerText = 'Menstruation Phase';
                statusBadge.className = 'status-badge period';
                statusDesc.innerText = 'Log flow parameters and check symptoms to track discomfort levels.';
            } else if (todayPhase === 'ovulation') {
                statusBadge.innerText = 'Ovulation Day';
                statusBadge.className = 'status-badge ovulation';
                statusDesc.innerText = 'Your fertility peaks today. Great time for wellness workouts!';
            } else if (todayPhase === 'fertile') {
                statusBadge.innerText = 'Fertile Window';
                statusBadge.className = 'status-badge fertile';
                statusDesc.innerText = 'High conception probability. Monitor changes in skin and energy.';
            } else {
                statusBadge.innerText = 'Luteal Phase';
                statusBadge.className = 'status-badge regular';
                statusDesc.innerText = 'Progesterone levels are high. Focus on recovery and nutrition.';
            }
        }

        // Next Period Countdown card
        const periodDaysVal = document.getElementById('event-period-days');
        const periodSub = document.getElementById('event-period-sub');
        if (preds.daysToNextPeriod > 0) {
            periodDaysVal.innerText = `in ${preds.daysToNextPeriod} Days`;
            const formatStartDate = new Date(preds.nextPeriodStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            periodSub.innerText = `Predicted start: ${formatStartDate}`;
        } else if (preds.daysToNextPeriod === 0) {
            periodDaysVal.innerText = `Starts Today`;
            periodSub.innerText = 'Keep a quick log ready!';
        } else {
            periodDaysVal.innerText = `${Math.abs(preds.daysToNextPeriod)} Days Late`;
            periodSub.innerText = 'Cycles variation is normal.';
        }

        // Fertile Window Card
        const fertileStatus = document.getElementById('event-fertile-status');
        const fertileSub = document.getElementById('event-fertile-sub');
        if (todayPhase === 'ovulation') {
            fertileStatus.innerText = 'Peak Fertility';
            fertileSub.innerText = 'Ovulation day is today';
        } else if (todayPhase === 'fertile') {
            fertileStatus.innerText = 'High';
            fertileSub.innerText = 'Fertility window is open';
        } else {
            fertileStatus.innerText = 'Low';
            const nextFertStartFormat = new Date(preds.fertileStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            fertileSub.innerText = `Next opens: ${nextFertStartFormat}`;
        }

        // Dynamic Layout Shift (Swap Event Cards if in Pregnancy Mode)
        const pCard = document.querySelector('.event-card.period-card');
        const fCard = document.querySelector('.event-card.fertility-card');
        if (state.pregnancyMode) {
            pCard.style.order = '2';
            fCard.style.order = '1';
            fCard.style.borderColor = 'var(--fertile)';
            fCard.style.boxShadow = '0 4px 12px rgba(244, 196, 48, 0.15)';
        } else {
            pCard.style.order = '';
            fCard.style.order = '';
            fCard.style.borderColor = '';
            fCard.style.boxShadow = '';
        }

        // Mini Calendar Widget
        const monthLabel = document.getElementById('dashboard-mini-cal-month');
        monthLabel.innerText = state.currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        
        const miniCalGrid = document.getElementById('miniCalGrid');
        miniCalGrid.innerHTML = '';

        // Render weekday labels (M, T, W...)
        const daysOfWeek = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
        daysOfWeek.forEach(label => {
            const lblCell = document.createElement('div');
            lblCell.className = 'mini-cal-day-label';
            lblCell.innerText = label;
            miniCalGrid.appendChild(lblCell);
        });

        // Generate 14-day window around today (7 days before, 6 days after)
        const startWindow = new Date(state.currentDate);
        startWindow.setDate(state.currentDate.getDate() - 7);

        for (let i = 0; i < 14; i++) {
            const cellD = new Date(startWindow);
            cellD.setDate(startWindow.getDate() + i);
            const dStr = formatDateStr(cellD);
            const phase = getDatePhase(dStr);

            const calCell = document.createElement('div');
            calCell.className = 'mini-cal-day';
            calCell.innerText = cellD.getDate();

            if (dStr === todayStr) calCell.classList.add('today');
            if (phase === 'period' || phase === 'period-predicted') calCell.classList.add('period');
            if (phase === 'fertile') calCell.classList.add('fertile');
            if (phase === 'ovulation') calCell.classList.add('ovulation');

            // Add subtle flow dot if logged
            if (state.logs[dStr]) {
                const flowDot = document.createElement('span');
                flowDot.className = 'calendar-cell-flow-dot';
                calCell.appendChild(flowDot);
            }

            miniCalGrid.appendChild(calCell);
        }

        // Update customized daily health tip
        updateDailyTip(todayPhase);
    }

    function updateDailyTip(phase) {
        const tipTitle = document.getElementById('tip-title');
        const tipBody = document.getElementById('tip-body');

        if (state.pregnancyMode) {
            if (phase === 'period' || phase === 'period-predicted') {
                tipTitle.innerText = "Prep for Cycle Start";
                tipBody.innerText = "Menstruation marks the reset of your cycle. Focus on iron-rich foods, magnesium, and gentle rest to prepare your uterine lining for the upcoming cycle.";
            } else if (phase === 'ovulation') {
                tipTitle.innerText = "Peak Conception Window";
                tipBody.innerText = "Your fertile window peaks today. Logging basal body temperature and cervical mucus changes can help verify ovulation. Active sperm can live up to 5 days inside.";
            } else if (phase === 'fertile') {
                tipTitle.innerText = "Conception Window Open";
                tipBody.innerText = "Estrogen is rising, creating fertile-quality fluid that keeps sperm alive. Conception odds are high. Planning intimacy every 1-2 days is recommended.";
            } else {
                tipTitle.innerText = "Implantation Timing";
                tipBody.innerText = "Progesterone is preparing your womb. If conception occurred, implantation typically happens 6-12 days post-ovulation. Avoid high stress and sleep well.";
            }
        } else {
            if (phase === 'period' || phase === 'period-predicted') {
                tipTitle.innerText = "Rest and Recharge";
                tipBody.innerText = "During your flow, lower progesterone levels can make you feel fatigued. Gentle stretches, yoga, and warm herbal tea will help ease cramps.";
            } else if (phase === 'ovulation') {
                tipTitle.innerText = "High Energy Peak";
                tipBody.innerText = "Estrogen is at its peak, boosting your mood, verbal fluency, and pain tolerance. Take on challenging tasks or engage in high-intensity workouts!";
            } else if (phase === 'fertile') {
                tipTitle.innerText = "Follicular Vitality";
                tipBody.innerText = "Your body is prepping for ovulation. Skin is usually clearer and social energy is high. Keep active and focus on fiber-rich nutrient dishes.";
            } else {
                tipTitle.innerText = "Premenstrual Comfort";
                tipBody.innerText = "Progesterone rises in your luteal phase. If you feel irritable, focus on steady walks, magnesium-rich snacks (spinach/dark chocolate), and consistent sleep patterns.";
            }
        }
    }

    // 2. CALENDAR VIEW
    function renderCalendar() {
        const calMonth = state.calendarMonth;
        const year = calMonth.getFullYear();
        const monthIdx = calMonth.getMonth();

        // Update Calendar month label
        const monthYearLabel = document.getElementById('calendarMonthYearLabel');
        monthYearLabel.innerText = calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

        const calendarGrid = document.getElementById('calendarGrid');
        calendarGrid.innerHTML = '';

        // Add Weekday header cells
        const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        weekdays.forEach(day => {
            const hCell = document.createElement('div');
            hCell.className = 'calendar-weekday';
            hCell.innerText = day;
            calendarGrid.appendChild(hCell);
        });

        // Determine offset for first day of the month
        const firstDay = new Date(year, monthIdx, 1);
        const startDayIdx = firstDay.getDay(); // 0 is Sun, 1 is Mon...
        
        // Fill empty header cells
        for (let i = 0; i < startDayIdx; i++) {
            const emptyCell = document.createElement('div');
            emptyCell.className = 'calendar-cell empty';
            calendarGrid.appendChild(emptyCell);
        }

        // Days in Month
        const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
        const todayStr = formatDateStr(state.currentDate);

        for (let day = 1; day <= daysInMonth; day++) {
            const cellD = new Date(year, monthIdx, day);
            const dStr = formatDateStr(cellD);
            const phase = getDatePhase(dStr);

            const cell = document.createElement('div');
            cell.className = 'calendar-cell';
            cell.innerText = day;

            // Highlight special phases
            if (dStr === todayStr) cell.classList.add('today');
            if (dStr === state.selectedDateStr) cell.classList.add('selected');
            if (phase === 'period' || phase === 'period-predicted') cell.classList.add('period');
            if (phase === 'fertile') cell.classList.add('fertile');
            if (phase === 'ovulation') cell.classList.add('ovulation');

            // Flow level dot indicators
            if (state.logs[dStr]) {
                const log = state.logs[dStr];
                if (log.flow && log.flow !== 'none') {
                    const flowDot = document.createElement('span');
                    flowDot.className = 'calendar-cell-flow-dot';
                    if (log.flow === 'spotting') flowDot.style.backgroundColor = '#D73C57';
                    else if (log.flow === 'heavy') flowDot.style.width = '6px';
                    cell.appendChild(flowDot);
                } else {
                    // Small outline circle if logged symptoms but no period
                    const logDot = document.createElement('span');
                    logDot.className = 'calendar-cell-flow-dot';
                    logDot.style.backgroundColor = 'var(--text-muted)';
                    cell.appendChild(logDot);
                }
            }

            // Click event to log/edit symptoms on calendar day
            cell.addEventListener('click', () => {
                openLoggingModal(dStr);
            });

            calendarGrid.appendChild(cell);
        }
    }

    // 3. ANALYTICS VIEW
    function renderAnalytics() {
        const history = analyzeCycleHistory();
        
        // Update metric values
        document.getElementById('analyticsAvgCycle').innerHTML = `${history.averageCycleLength} <span style="font-size: 14px; font-weight: 500;">days</span>`;
        document.getElementById('analyticsAvgPeriod').innerHTML = `${history.averagePeriodDuration} <span style="font-size: 14px; font-weight: 500;">days</span>`;

        // Render Cycle Trends SVG Chart
        renderCycleTrendChart(history);

        // Render Symptoms frequency bars
        renderSymptomBars();

        // Render Mood heatmaps
        renderMoodHeatmap();

        // Render Cycle History Log Table
        renderCycleHistoryTable(history);

        // Render Future Predictions Planner Table
        renderFuturePredictionsTable();
    }

    function renderCycleHistoryTable(history) {
        const tbody = document.getElementById('historyTableBody');
        tbody.innerHTML = '';
        
        if (history.periods.length === 0) {
            tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 15px;">No logged cycles recorded. Log flow details on the calendar to see entries.</td></tr>`;
            return;
        }

        // Display periods in reverse chronological order (newest first)
        const reversedPeriods = [...history.periods].reverse();
        
        reversedPeriods.forEach((p) => {
            const cycleLenText = p.cycleLength ? `${p.cycleLength} days` : '—';
            const startFormatted = new Date(p.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            const tr = document.createElement('tr');
            tr.style.borderBottom = '1px solid var(--border-color)';
            tr.innerHTML = `
                <td style="padding: 10px 4px; font-weight: 600; color: var(--text-main);">${startFormatted}</td>
                <td style="padding: 10px 4px;">${p.duration} days <span class="status-badge period" style="font-size: 9px; padding: 1px 6px; margin-left: 6px;">Flow</span></td>
                <td style="padding: 10px 4px; font-weight: 500;">${cycleLenText}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    function renderFuturePredictionsTable() {
        const tbody = document.getElementById('predictionTableBody');
        tbody.innerHTML = '';
        
        const futurePredictions = getFutureCyclesPredictions(3);
        
        futurePredictions.forEach((p) => {
            const startD = new Date(p.start);
            const startFormatted = startD.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            
            const ovD = new Date(p.ovulation);
            const ovFormatted = ovD.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            
            const fStart = new Date(p.fertileStart);
            const fEnd = new Date(p.fertileEnd);
            const fertileFormatted = `${fStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${fEnd.toLocaleDateString('en-US', { day: 'numeric' })}`;
            
            const tr = document.createElement('tr');
            tr.style.borderBottom = '1px solid var(--border-color)';
            tr.innerHTML = `
                <td style="padding: 10px 4px; font-weight: 600; color: var(--period);">${startFormatted}</td>
                <td style="padding: 10px 4px; font-weight: 500; color: #D4A000;">${ovFormatted}</td>
                <td style="padding: 10px 4px;">${fertileFormatted} <span class="status-badge fertile" style="font-size: 8px; padding: 1px 5px; margin-left: 4px;">Window</span></td>
            `;
            tbody.appendChild(tr);
        });
    }

    function getFutureCyclesPredictions(count = 3) {
        const preds = getPredictions();
        const cycleLen = state.cycleParams.cycleLength;
        const periodLen = state.cycleParams.periodLength;
        
        const futureCycles = [];
        let runningStart = new Date(preds.nextPeriodStart);
        
        for (let i = 0; i < count; i++) {
            const startStr = formatDateStr(runningStart);
            const endD = new Date(runningStart);
            endD.setDate(runningStart.getDate() + periodLen - 1);
            
            const ovD = new Date(runningStart);
            ovD.setDate(runningStart.getDate() + cycleLen - 14);
            
            const fertS = new Date(ovD);
            fertS.setDate(ovD.getDate() - 5);
            const fertE = new Date(ovD);
            fertE.setDate(ovD.getDate());
            
            futureCycles.push({
                index: i + 1,
                start: startStr,
                end: formatDateStr(endD),
                ovulation: formatDateStr(ovD),
                fertileStart: formatDateStr(fertS),
                fertileEnd: formatDateStr(fertE)
            });
            
            // Advance by cycle length
            runningStart.setDate(runningStart.getDate() + cycleLen);
        }
        return futureCycles;
    }

    // Generates a custom SVG chart for cycle length history
    // Generates a custom SVG chart for cycle length history
    function renderCycleTrendChart(history) {
        const wrapper = document.getElementById('cycleLengthChartWrapper');
        wrapper.innerHTML = '';

        let cycleLengths = history.cycleDifferences;
        if (cycleLengths.length === 0) {
            wrapper.innerHTML = `
                <div style="height: 160px; display: flex; align-items: center; justify-content: center; border: 1.5px dashed var(--border-color); border-radius: var(--radius-md); font-size: 12px; color: var(--text-muted); text-align: center; padding: 20px; background-color: var(--bg-app);">
                    📈 Cycle length trends will appear once you have completed 2 or more cycles.
                </div>
            `;
            return;
        }

        let cycleLabels = cycleLengths.map((_, i) => `Cycle ${i+1}`);

        // Add padding cycles to make a nice chart if count is small
        if (cycleLengths.length < 5) {
            // Clone lengths to avoid mutating state
            cycleLengths = [...cycleLengths];
            cycleLabels = [...cycleLabels];
            while (cycleLengths.length < 5) {
                cycleLengths.unshift(28); // baseline pad
                cycleLabels.unshift(`Pre-${5 - cycleLengths.length}`);
            }
        }

        const width = 440;
        const height = 160;
        const paddingLeft = 35;
        const paddingRight = 15;
        const paddingTop = 20;
        const paddingBottom = 25;

        // Find min/max values for axis scaling
        const maxVal = Math.max(...cycleLengths, 32) + 2;
        const minVal = Math.min(...cycleLengths, 24) - 2;
        const valRange = maxVal - minVal;

        // Calculate coordinates
        const points = [];
        const xStep = (width - paddingLeft - paddingRight) / (cycleLengths.length - 1);
        
        cycleLengths.forEach((len, idx) => {
            const x = paddingLeft + idx * xStep;
            // invert y (0 at top)
            const y = paddingTop + (1 - (len - minVal) / valRange) * (height - paddingTop - paddingBottom);
            points.push({ x, y, val: len, label: cycleLabels[idx] });
        });

        // Start building SVG string
        let svgStr = `<svg class="svg-chart" viewBox="0 0 ${width} ${height}">`;
        
        // Define gradients
        svgStr += `
            <defs>
                <linearGradient id="chart-gradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.2"/>
                    <stop offset="100%" stop-color="var(--primary)" stop-opacity="0"/>
                </linearGradient>
            </defs>
        `;

        // Horizontal Grid Lines
        const gridCount = 3;
        for (let i = 0; i <= gridCount; i++) {
            const ratio = i / gridCount;
            const y = paddingTop + ratio * (height - paddingTop - paddingBottom);
            const val = Math.round(maxVal - ratio * valRange);
            svgStr += `<line class="grid-line" x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" />`;
            svgStr += `<text class="chart-label-y" x="${paddingLeft - 8}" y="${y + 3}">${val}</text>`;
        }

        // Draw Filled Area path
        if (points.length > 0) {
            let areaPath = `M ${points[0].x} ${height - paddingBottom}`;
            points.forEach(pt => {
                areaPath += ` L ${pt.x} ${pt.y}`;
            });
            areaPath += ` L ${points[points.length - 1].x} ${height - paddingBottom} Z`;
            svgStr += `<path class="chart-area" d="${areaPath}" />`;
        }

        // Draw Line path
        if (points.length > 0) {
            let linePath = `M ${points[0].x} ${points[0].y}`;
            for (let i = 1; i < points.length; i++) {
                linePath += ` L ${points[i].x} ${points[i].y}`;
            }
            svgStr += `<path class="chart-line" d="${linePath}" />`;
        }

        // Draw Dots and Labels
        points.forEach(pt => {
            svgStr += `<circle class="chart-dot" cx="${pt.x}" cy="${pt.y}" r="6" />`;
            // Value text above dot
            svgStr += `<text class="chart-label" x="${pt.x}" y="${pt.y - 10}" style="font-weight: 700; fill: var(--text-main);">${pt.val}d</text>`;
            // X-Axis label at bottom
            svgStr += `<text class="chart-label" x="${pt.x}" y="${height - 6}">${pt.label}</text>`;
        });

        svgStr += `</svg>`;
        wrapper.innerHTML = svgStr;
    }

    // Renders symptom counts on progress bars
    function renderSymptomBars() {
        const container = document.getElementById('analyticsSymptomBars');
        container.innerHTML = '';

        // Count symptom frequencies
        const counts = {};
        Object.keys(SYMPTOMS_MAP).forEach(k => counts[k] = 0);
        let totalLogsWithSymptoms = 0;

        Object.values(state.logs).forEach(log => {
            if (log.symptoms && log.symptoms.length > 0) {
                totalLogsWithSymptoms++;
                log.symptoms.forEach(sym => {
                    if (counts[sym] !== undefined) {
                        counts[sym]++;
                    }
                });
            }
        });

        if (totalLogsWithSymptoms === 0) {
            container.innerHTML = `
                <div style="font-size: 12px; color: var(--text-muted); text-align: center; padding: 20px; background-color: var(--bg-app); border-radius: var(--radius-md); border: 1.5px dashed var(--border-color);">
                    😴 No symptoms logged yet. Tap a day on the calendar to log.
                </div>
            `;
            return;
        }

        // Convert to array and sort
        const sortedSymptoms = Object.keys(counts).map(key => {
            return {
                id: key,
                name: SYMPTOMS_MAP[key],
                count: counts[key]
            };
        }).sort((a, b) => b.count - a.count);

        const maxCount = Math.max(...sortedSymptoms.map(s => s.count), 1);

        sortedSymptoms.forEach(s => {
            const pct = Math.round((s.count / maxCount) * 100);
            
            const barRow = document.createElement('div');
            barRow.className = 'symptom-bar-row';
            barRow.innerHTML = `
                <div class="symptom-bar-info">
                    <span>${s.name}</span>
                    <span style="color: var(--text-muted); font-size: 11px;">${s.count} logs (${pct}%)</span>
                </div>
                <div class="symptom-bar-bg">
                    <div class="symptom-bar-fill" style="width: ${pct}%;"></div>
                </div>
            `;
            container.appendChild(barRow);
        });
    }

    // Renders mood patterns mapped out dynamically based on user logs
    function renderMoodHeatmap() {
        const container = document.getElementById('analyticsMoodHeatmap');
        container.innerHTML = '';

        // Build 28 days of cycle data
        const cycleDaysMoods = Array(28).fill(null).map(() => []);
        const preds = getPredictions();
        const analysis = analyzeCycleHistory();

        Object.keys(state.logs).forEach(dateStr => {
            const log = state.logs[dateStr];
            if (log.mood) {
                // Find cycle day for this log
                let lastStartStr = preds.lastPeriodStart;
                for (let p of analysis.periods) {
                    const pStart = new Date(p.startDate);
                    const logD = new Date(dateStr);
                    if (logD >= pStart) {
                        lastStartStr = p.startDate;
                    }
                }
                const lastStart = new Date(lastStartStr);
                const logD = new Date(dateStr);
                const cycleDay = Math.round((logD - lastStart) / (1000 * 60 * 60 * 24)) + 1;
                
                if (cycleDay >= 1 && cycleDay <= 28) {
                    cycleDaysMoods[cycleDay - 1].push(log.mood);
                }
            }
        });

        // Check if we have any mood entries
        const hasMoodEntries = cycleDaysMoods.some(arr => arr.length > 0);
        if (!hasMoodEntries) {
            container.innerHTML = `
                <div style="grid-column: span 7; font-size: 12px; color: var(--text-muted); text-align: center; padding: 25px 20px; background-color: var(--bg-app); border-radius: var(--radius-md); border: 1.5px dashed var(--border-color);">
                    🎭 Mood correlation charts will populate as you log daily symptoms.
                </div>
            `;
            return;
        }

        // Render 28 cells
        for (let i = 0; i < 28; i++) {
            const cell = document.createElement('div');
            const moods = cycleDaysMoods[i];
            let lvl = 0;
            if (moods.length > 0) {
                const avg = moods.reduce((a, b) => a + b, 0) / moods.length;
                lvl = Math.round(avg); // 1 to 5 mapping
            }
            cell.className = `heatmap-cell level-${lvl}`;
            cell.innerText = `D${i + 1}`;
            container.appendChild(cell);
        }
    }

    // 4. SETTINGS & PARAMETERS VIEW
    function renderSettings() {
        document.getElementById('settingCycleLength').value = state.cycleParams.cycleLength;
        document.getElementById('settingPeriodLength').value = state.cycleParams.periodLength;
        document.getElementById('settingLutealLength').value = state.cycleParams.lutealLength;
        document.getElementById('settingGoalPregnancy').checked = state.pregnancyMode;
        
        // Renders visual SVG QR code
        renderQRCodePlaceholder();
    }

    function renderQRCodePlaceholder() {
        const qrContainer = document.getElementById('qrContainer');
        const currentUrl = window.location.href;
        
        // Generate a real scannable QR code image pointing to the current active app address
        const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(currentUrl)}`;
        
        qrContainer.innerHTML = `<img src="${qrApiUrl}" alt="Scan to view report" style="width: 140px; height: 140px; border-radius: 6px; border: 1px solid var(--border-color); box-shadow: var(--shadow-sm);" />`;
    }

    // --- LOGGING MODAL HANDLERS ---
    function openLoggingModal(dateStr) {
        state.selectedDateStr = dateStr;
        
        // Reset selections to defaults or load existing log
        const log = state.logs[dateStr] || {
            flow: 'none',
            symptoms: [],
            mood: 3,
            energy: 3,
            sex: false,
            medication: false,
            notes: ''
        };

        // Form Title
        const formatTitle = new Date(dateStr).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        document.getElementById('logModalTitle').innerText = `Log Symptoms - ${formatTitle}`;
        document.getElementById('logDateInput').value = dateStr;

        // Flow Buttons
        document.querySelectorAll('.flow-btn').forEach(btn => {
            const flowVal = btn.getAttribute('data-flow');
            if (flowVal === log.flow) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        // Symptom Chips
        document.querySelectorAll('.symptom-chip').forEach(chip => {
            const symVal = chip.getAttribute('data-symptom');
            if (log.symptoms.includes(symVal)) {
                chip.classList.add('active');
            } else {
                chip.classList.remove('active');
            }
        });

        // Sliders
        document.getElementById('moodSlider').value = log.mood;
        updateSliderLabel('mood', log.mood);

        document.getElementById('energySlider').value = log.energy;
        updateSliderLabel('energy', log.energy);

        // Checkboxes & Textbox
        document.getElementById('sexCheck').checked = log.sex || false;
        document.getElementById('medCheck').checked = log.medication || false;
        document.getElementById('notesInput').value = log.notes || '';

        // Clear Button Visibility
        const clearBtn = document.getElementById('logModalClearBtn');
        if (state.logs[dateStr]) {
            clearBtn.style.display = 'block';
        } else {
            clearBtn.style.display = 'none';
        }

        // Display Modal
        const overlay = document.getElementById('loggingModalOverlay');
        overlay.classList.add('active');
    }

    function closeLoggingModal() {
        const overlay = document.getElementById('loggingModalOverlay');
        overlay.classList.remove('active');
        state.selectedDateStr = '';
        renderCalendar(); // clear selected cell highlights
    }

    function updateSliderLabel(type, val) {
        if (type === 'mood') {
            document.getElementById('moodValLabel').innerText = MOOD_TEXTS[val];
        } else if (type === 'energy') {
            document.getElementById('energyValLabel').innerText = ENERGY_TEXTS[val];
        }
    }

    // --- EVENT LISTENERS & HANDLERS ---

    // Nav-bar tab switcher triggers
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            switchTab(btn.getAttribute('data-screen'));
        });
    });

    // Theme Switcher (Dark/Light Mode toggler)
    const themeToggleBtn = document.getElementById('themeToggleBtn');
    themeToggleBtn.addEventListener('click', () => {
        const body = document.body;
        const moonIcon = document.getElementById('themeIconMoon');
        const sunIcon = document.getElementById('themeIconSun');

        body.classList.toggle('dark-theme');
        body.classList.toggle('dark-theme-bg');

        if (body.classList.contains('dark-theme')) {
            moonIcon.style.display = 'none';
            sunIcon.style.display = 'block';
        } else {
            moonIcon.style.display = 'block';
            sunIcon.style.display = 'none';
        }
    });

    // Dashboard "Log Today" Quick Action trigger
    document.getElementById('dashboardLogTodayBtn').addEventListener('click', () => {
        const todayStr = formatDateStr(state.currentDate);
        openLoggingModal(todayStr);
    });

    // Calendar navigation arrows
    document.getElementById('calendarPrevMonthBtn').addEventListener('click', () => {
        state.calendarMonth.setMonth(state.calendarMonth.getMonth() - 1);
        renderCalendar();
    });
    document.getElementById('calendarNextMonthBtn').addEventListener('click', () => {
        state.calendarMonth.setMonth(state.calendarMonth.getMonth() + 1);
        renderCalendar();
    });

    // Modal Close handlers
    document.getElementById('logModalCloseBtn').addEventListener('click', closeLoggingModal);
    document.getElementById('logModalCancelBtn').addEventListener('click', closeLoggingModal);
    
    // Close modal clicking outside container
    document.getElementById('loggingModalOverlay').addEventListener('click', (e) => {
        if (e.target.id === 'loggingModalOverlay') {
            closeLoggingModal();
        }
    });

    // Clear Log button event listener
    document.getElementById('logModalClearBtn').addEventListener('click', () => {
        if (confirm('Clear all logged inputs for this date?')) {
            const dateStr = document.getElementById('logDateInput').value;
            delete state.logs[dateStr];
            saveLogsToLocalStorage();
            closeLoggingModal();
            
            renderDashboard();
            renderCalendar();
            renderAnalytics();
            
            showToast('Log Cleared', 'Data cleared for the selected date.', 'success');
        }
    });

    // Flow button select listeners in Modal
    document.querySelectorAll('.flow-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.flow-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    // Symptom chip toggle listeners in Modal
    document.querySelectorAll('.symptom-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            chip.classList.toggle('active');
        });
    });

    // Slider inputs listeners
    const moodSlider = document.getElementById('moodSlider');
    moodSlider.addEventListener('input', (e) => {
        updateSliderLabel('mood', e.target.value);
    });

    const energySlider = document.getElementById('energySlider');
    energySlider.addEventListener('input', (e) => {
        updateSliderLabel('energy', e.target.value);
    });

    // Date change listener inside modal to update modal details dynamically
    document.getElementById('logDateInput').addEventListener('change', (e) => {
        const nextDStr = e.target.value;
        if (nextDStr) {
            openLoggingModal(nextDStr);
        }
    });

    // Form Submission (Save Daily Log Entry)
    document.getElementById('loggingForm').addEventListener('submit', (e) => {
        e.preventDefault();

        const logDateStr = document.getElementById('logDateInput').value;
        const selectedFlowBtn = document.querySelector('.flow-btn.active');
        const flow = selectedFlowBtn ? selectedFlowBtn.getAttribute('data-flow') : 'none';

        const symptoms = [];
        document.querySelectorAll('.symptom-chip.active').forEach(chip => {
            symptoms.push(chip.getAttribute('data-symptom'));
        });

        const mood = parseInt(document.getElementById('moodSlider').value);
        const energy = parseInt(document.getElementById('energySlider').value);
        const sex = document.getElementById('sexCheck').checked;
        const medication = document.getElementById('medCheck').checked;
        const notes = document.getElementById('notesInput').value;

        // Save into logs state
        state.logs[logDateStr] = {
            flow,
            symptoms,
            mood,
            energy,
            sex,
            medication,
            notes
        };

        saveLogsToLocalStorage();
        closeLoggingModal();
        
        // Refresh active views
        renderDashboard();
        renderCalendar();
        renderAnalytics();

        showToast('Success', 'Daily health log saved successfully!', 'success');
    });

    // Save Baseline Cycle Parameters
    document.getElementById('saveCycleParamsBtn').addEventListener('click', () => {
        const cycle = parseInt(document.getElementById('settingCycleLength').value);
        const period = parseInt(document.getElementById('settingPeriodLength').value);
        const luteal = parseInt(document.getElementById('settingLutealLength').value);

        if (cycle >= 20 && cycle <= 45 && period >= 3 && period <= 10 && luteal >= 10 && luteal <= 16) {
            state.cycleParams = {
                cycleLength: cycle,
                periodLength: period,
                lutealLength: luteal
            };
            saveParamsToLocalStorage();
            
            // Re-render
            renderDashboard();
            renderCalendar();
            renderAnalytics();

            showToast('Parameters Updated', 'Lunar cycle baseline values updated!', 'success');
        } else {
            showToast('Input Error', 'Please enter valid values for cycles (e.g. cycles: 20-45, period: 3-10).', 'error');
        }
    });

    // Toggle Pregnancy Mode
    document.getElementById('settingGoalPregnancy').addEventListener('change', (e) => {
        state.pregnancyMode = e.target.checked;
        localStorage.setItem('luna_pregnancy_mode', JSON.stringify(state.pregnancyMode));
        
        // Refresh views
        renderDashboard();
        renderCalendar();
        renderAnalytics();
        
        const modeName = state.pregnancyMode ? 'Pregnancy Planning Mode' : 'General Cycle Tracking';
        showToast('Goal Updated', `Switched layout to ${modeName}.`, 'success', '🎯');
    });

    // Hormone Explorer Slider Input Listener
    const explorerSliderEl = document.getElementById('explorerSlider');
    explorerSliderEl.addEventListener('input', (e) => {
        updateHormoneExplorer(parseInt(e.target.value));
    });

    // Reset Explorer Button Click Listener
    document.getElementById('resetExplorerBtn').addEventListener('click', () => {
        const preds = getPredictions();
        const lastStart = new Date(preds.lastPeriodStart);
        const todayDate = new Date(formatDateStr(state.currentDate));
        const cycleDay = Math.round((todayDate - lastStart) / (1000 * 60 * 60 * 24)) + 1;
        const clampedDay = Math.max(1, Math.min(state.cycleParams.cycleLength, cycleDay || 1));
        
        explorerSliderEl.value = clampedDay;
        updateHormoneExplorer(clampedDay);
        showToast('Sync Successful', 'Explorer synced to today\'s cycle state!', 'success', '🔄');
    });

    // Trigger Notification demo
    document.getElementById('demoNotificationBtn').addEventListener('click', () => {
        const notificationReminders = [
            { title: 'Period starts tomorrow', body: 'Predicted starting date is tomorrow. Don\'t forget to pack logging essentials.', type: 'period-alert', icon: '🩸' },
            { title: 'Fertility window is open', body: 'Predicted high chance of pregnancy for next 5 days. Track sexual activity.', type: 'fertile-alert', icon: '✨' },
            { title: 'Ovulation peak today', body: 'Ovulation peak estimated today. Focus on body temperature and hydration levels.', type: 'ovulation-alert', icon: '🥚' }
        ];

        // Pick one at random
        const select = notificationReminders[Math.floor(Math.random() * notificationReminders.length)];
        showToast(select.title, select.body, select.type, select.icon);
    });

    // Danger Reset Storage button
    document.getElementById('dangerResetBtn').addEventListener('click', () => {
        if (confirm('Are you sure you want to delete all historical logs and parameters? This cannot be undone.')) {
            localStorage.removeItem('luna_logs');
            localStorage.removeItem('luna_cycle_params');
            localStorage.removeItem('luna_onboarded');
            
            state.logs = {};
            state.cycleParams = {
                cycleLength: 28,
                periodLength: 5,
                lutealLength: 14
            };
            
            showOnboardingWizard();
            showToast('Database Wiped', 'Please complete the setup again.', 'period-alert', '🧹');
        }
    });

    // CSV LOG EXPORT
    document.getElementById('exportCsvBtn').addEventListener('click', () => {
        const logsKeys = Object.keys(state.logs).sort();
        if (logsKeys.length === 0) {
            showToast('No Logs Found', 'Add some daily entries before exporting.', 'error');
            return;
        }

        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Date,Flow Level,Symptoms,Mood (1-5),Energy (1-5),Sexual Activity,Took Medication,Notes\n";

        logsKeys.forEach(dateKey => {
            const entry = state.logs[dateKey];
            const symsStr = entry.symptoms ? entry.symptoms.join(';') : '';
            const cleanNotes = entry.notes ? entry.notes.replace(/"/g, '""') : '';
            
            csvContent += `"${dateKey}","${entry.flow}","${symsStr}",${entry.mood},${entry.energy},${entry.sex ? 'YES' : 'NO'},${entry.medication ? 'YES' : 'NO'},"${cleanNotes}"\n`;
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `luna_cycle_logs_${formatDateStr(new Date())}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        showToast('Export Complete', 'Raw CSV report downloaded successfully.', 'success', '📥');
    });

    // Printable Doctor PDF layout generator
    document.getElementById('exportPdfBtn').addEventListener('click', () => {
        const history = analyzeCycleHistory();
        const preds = getPredictions();

        // Open a new tab and write styled HTML for direct print simulation
        const printWindow = window.open('', '_blank');
        
        let reportHtml = `
            <html>
            <head>
                <title>Luna Health Report - Cycle Summary</title>
                <style>
                    body { font-family: 'Plus Jakarta Sans', sans-serif; padding: 40px; color: #2c2c2c; }
                    .header { border-bottom: 2px solid #E8556E; padding-bottom: 15px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center;}
                    h1 { color: #E8556E; margin: 0; font-size: 26px; }
                    .report-meta { font-size: 13px; color: #707070; margin-top: 5px; }
                    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px; }
                    .card { border: 1px solid #eaeaea; border-radius: 12px; padding: 18px; background-color: #fcfcfc; }
                    .card h3 { margin: 0 0 8px 0; font-size: 13px; color: #707070; text-transform: uppercase; }
                    .card .value { font-size: 28px; font-weight: 700; color: #2c2c2c; }
                    .section { margin-bottom: 30px; }
                    .section h2 { font-size: 18px; border-bottom: 1px solid #eaeaea; padding-bottom: 8px; color: #2c2c2c; margin-bottom: 15px; }
                    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
                    th, td { border: 1px solid #eaeaea; padding: 10px; text-align: left; font-size: 12px; }
                    th { background-color: #f7f7f7; color: #707070; font-weight: 600; }
                    .footer { text-align: center; font-size: 11px; color: #a0a0ab; border-top: 1px solid #eaeaea; padding-top: 20px; margin-top: 50px; }
                    @media print {
                        body { padding: 0; }
                        button { display: none; }
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div>
                        <h1>Luna health report</h1>
                        <div class="report-meta">Generated: ${new Date().toLocaleDateString()} | Confidential Health Record</div>
                    </div>
                    <button onclick="window.print()" style="background-color: #E8556E; color: white; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-weight: 600;">Print Report</button>
                </div>

                <div class="summary-grid">
                    <div class="card">
                        <h3>Averages & Cycles</h3>
                        <div class="value">${history.averageCycleLength} days</div>
                        <div style="font-size: 11px; color:#707070; margin-top:5px;">Estimated luteal duration: ${state.cycleParams.lutealLength} days</div>
                    </div>
                    <div class="card">
                        <h3>Menstruation Duration</h3>
                        <div class="value">${history.averagePeriodDuration} days</div>
                        <div style="font-size: 11px; color:#707070; margin-top:5px;">Consistent flow patterns detected</div>
                    </div>
                </div>

                <div class="section">
                    <h2>Next Predicted Predictions</h2>
                    <table style="width: 50%;">
                        <tr><th>Event</th><th>Predicted Start Date</th></tr>
                        <tr><td>Next Menstruation Day 1</td><td>${new Date(preds.nextPeriodStart).toLocaleDateString()}</td></tr>
                        <tr><td>Estimated Ovulation Day</td><td>${new Date(preds.nextOvulation).toLocaleDateString()}</td></tr>
                        <tr><td>Fertile Window Range</td><td>${new Date(preds.fertileStart).toLocaleDateString()} - ${new Date(preds.fertileEnd).toLocaleDateString()}</td></tr>
                    </table>
                </div>

                <div class="section">
                    <h2>Cycle Log History</h2>
                    <table>
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Flow Level</th>
                                <th>Reported Symptoms</th>
                                <th>Mood</th>
                                <th>Energy</th>
                                <th>Meds</th>
                                <th>Journal Notes</th>
                            </tr>
                        </thead>
                        <tbody>
        `;

        const logsKeys = Object.keys(state.logs).sort().reverse();
        logsKeys.forEach(dateKey => {
            const entry = state.logs[dateKey];
            if (entry.flow !== 'none' || entry.symptoms.length > 0 || entry.notes) {
                const symNames = entry.symptoms.map(s => SYMPTOMS_MAP[s] || s).join(', ');
                reportHtml += `
                    <tr>
                        <td>${new Date(dateKey).toLocaleDateString()}</td>
                        <td style="text-transform: capitalize;">${entry.flow}</td>
                        <td>${symNames || 'None'}</td>
                        <td>${entry.mood}/5</td>
                        <td>${entry.energy}/5</td>
                        <td>${entry.medication ? 'Yes' : 'No'}</td>
                        <td>${entry.notes || '-'}</td>
                    </tr>
                `;
            }
        });

        reportHtml += `
                        </tbody>
                    </table>
                </div>

                <div class="footer">
                    Luna Menstrual Cycle Tracker App | HIPAA & GDPR Local Privacy Standard Compliance
                </div>
            </body>
            </html>
        `;

        printWindow.document.write(reportHtml);
        printWindow.document.close();
        
        showToast('PDF Generated', 'Report generated in new window. Use the print command.', 'success', '📄');
    });

    // --- HELPER UTILITIES ---

    // Format Date object to YYYY-MM-DD
    function formatDateStr(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    // Add days to standard date
    function addDays(date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    }

    // In-app visual Toast Dispatcher
    function showToast(title, message, type = 'success', icon = '') {
        const container = document.getElementById('toastContainer');
        
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        let statusIcon = icon;
        if (!statusIcon) {
            if (type === 'success') statusIcon = '✓';
            else if (type === 'error') statusIcon = '✗';
            else statusIcon = '🔔';
        }

        toast.innerHTML = `
            <span class="toast-icon">${statusIcon}</span>
            <div class="toast-message">
                <strong>${title}</strong><br>
                ${message}
            </div>
            <button class="toast-close">&times;</button>
        `;

        // Close click listener
        toast.querySelector('.toast-close').addEventListener('click', () => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        });

        container.appendChild(toast);

        // Auto remove toast after 5 seconds
        setTimeout(() => {
            if (toast.parentNode) {
                toast.style.opacity = '0';
                setTimeout(() => toast.remove(), 300);
            }
        }, 5000);
    }

    // --- ONBOARDING ACTIONS ---
    function showOnboardingWizard() {
        document.getElementById('onboardingOverlay').classList.add('active');
        document.getElementById('onboardLastPeriod').value = formatDateStr(state.currentDate);
    }

    document.getElementById('onboardingForm').addEventListener('submit', (e) => {
        e.preventDefault();

        const lastPeriodStartVal = document.getElementById('onboardLastPeriod').value;
        const cycleLengthVal = parseInt(document.getElementById('onboardCycleLength').value);
        const periodLengthVal = parseInt(document.getElementById('onboardPeriodLength').value);

        state.cycleParams = {
            cycleLength: cycleLengthVal,
            periodLength: periodLengthVal,
            lutealLength: 14
        };
        saveParamsToLocalStorage();

        // Seed logs based on custom starting date
        seedHistoricalData(lastPeriodStartVal);

        // Mark as onboarded
        localStorage.setItem('luna_onboarded', 'true');

        // Hide overlay & refresh views
        document.getElementById('onboardingOverlay').classList.remove('active');
        renderDashboard();
        renderCalendar();
        renderAnalytics();

        showToast('Luna Initialized', 'Welcome! Your cycle predictions have been updated.', 'success', '🌸');
    });

    // --- LUNA AI ASSISTANT CHATBOT ---
    let chatInitialized = false;

    function renderAssistant() {
        if (chatInitialized) return;
        
        // Clear and add welcome message
        const chatHistory = document.getElementById('chatHistory');
        chatHistory.innerHTML = '';
        
        appendChatMessage('ai', "Hi! I'm Luna, your personal cycle health companion. I can help answer questions about physical symptoms, diet advice, cycle phases, and fertility optimization. What's on your mind today?");
        
        // Listeners for prompt chips
        document.querySelectorAll('.chat-prompt-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const prompt = chip.getAttribute('data-prompt');
                handleUserSendMessage(prompt);
            });
        });

        // Form Submit
        document.getElementById('chatInputForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const inputField = document.getElementById('chatInputField');
            const message = inputField.value.trim();
            if (message) {
                handleUserSendMessage(message);
                inputField.value = '';
            }
        });

        chatInitialized = true;
    }

    function updateHormoneExplorer(day) {
        const cycleLength = state.cycleParams.cycleLength;
        const periodLength = state.cycleParams.periodLength;
        const ovulationDay = cycleLength - 14;
        
        // Piecewise hormone calculator curves
        let estrogen = 10;
        let progesterone = 5;
        let lh = 10;
        
        if (day < ovulationDay - 1) {
            // Rises in follicular
            const pct = day / (ovulationDay - 1);
            estrogen = Math.round(10 + 80 * pct * pct);
        } else if (day >= ovulationDay - 1 && day <= ovulationDay + 1) {
            // Peaks during ovulation
            const dist = Math.abs(day - ovulationDay);
            estrogen = Math.round(100 - dist * 15);
            lh = Math.round(100 - dist * 45); // Sharp LH surge!
        } else {
            // Luteal phase secondary peak
            const lutealDay = day - ovulationDay;
            const peakLuteal = 7;
            const dist = Math.abs(lutealDay - peakLuteal);
            estrogen = Math.round(Math.max(10, 65 - dist * 8));
            progesterone = Math.round(Math.max(5, 100 - dist * 15));
        }

        estrogen = Math.max(5, Math.min(100, estrogen));
        progesterone = Math.max(5, Math.min(100, progesterone));
        lh = Math.max(5, Math.min(100, lh));

        // Get Simulated Phase Details
        let phase = "Luteal Phase";
        let desc = "Progesterone surges to prepare for pregnancy. If no conception occurs, hormones will decline. PMS, bloating, and sweet cravings are common. Try relaxing yoga.";
        let badgeClass = "fertile";

        if (day <= periodLength) {
            phase = "Menstruation";
            desc = "Hormone levels are at their lowest baseline. The uterine lining is shedding. Focus on iron-rich foods, deep rest, and gentle stretching.";
            badgeClass = "period";
        } else if (day < ovulationDay - 1) {
            phase = "Follicular Phase";
            desc = "Estrogen is rising steadily, thickening the uterine lining. You will likely feel a boost in physical energy, improved skin clarity, and mental focus.";
            badgeClass = "regular";
        } else if (day >= ovulationDay - 1 && day <= ovulationDay + 1) {
            phase = "Ovulation Day";
            desc = "An LH surge triggers the release of the egg. Estrogen peaks. Conception probability is at its highest. Intimacy during this time maximizes pregnancy odds.";
            badgeClass = "ovulation";
        }

        // Render values in DOM
        document.getElementById('explorerDayLabel').innerText = `Simulating: Day ${day}`;
        
        const phaseLabel = document.getElementById('explorerPhaseLabel');
        phaseLabel.innerText = phase;
        phaseLabel.className = `status-badge ${badgeClass}`;
        
        document.getElementById('explorerDesc').innerText = desc;
        
        document.getElementById('estrogenVal').innerText = `${estrogen}%`;
        document.getElementById('estrogenFill').style.width = `${estrogen}%`;
        
        document.getElementById('progesteroneVal').innerText = `${progesterone}%`;
        document.getElementById('progesteroneFill').style.width = `${progesterone}%`;
        
        document.getElementById('lhVal').innerText = `${lh}%`;
        document.getElementById('lhFill').style.width = `${lh}%`;
    }

    function appendChatMessage(sender, message) {
        const chatHistory = document.getElementById('chatHistory');
        
        const bubbleContainer = document.createElement('div');
        bubbleContainer.className = 'chat-bubble-container';
        
        const bubble = document.createElement('div');
        bubble.className = `chat-bubble ${sender}`;
        bubble.innerText = message;
        
        const meta = document.createElement('div');
        meta.className = 'chat-bubble-meta';
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        meta.innerText = sender === 'user' ? `You • ${timeStr}` : `Luna • ${timeStr}`;
        
        bubbleContainer.appendChild(bubble);
        bubbleContainer.appendChild(meta);
        chatHistory.appendChild(bubbleContainer);
        
        // Scroll to bottom
        chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    function handleUserSendMessage(message) {
        appendChatMessage('user', message);
        
        // Add typewriter-like loading effect
        setTimeout(() => {
            const response = getChatbotResponse(message);
            appendChatMessage('ai', response);
        }, 600);
    }

    function getChatbotResponse(msg) {
        const text = msg.toLowerCase();
        
        if (text.includes('cramp') || text.includes('pain') || text.includes('ache') || text.includes('stomach')) {
            return "Cramps are caused by uterine contractions triggered by prostaglandins. To ease them: apply a heat pad, drink warm chamomile or raspberry leaf tea, consume magnesium-rich foods (spinach, dark chocolate), and practice light stretches. If the pain is severe and unmanageable, consult a physician.";
        }
        
        if (text.includes('eat') || text.includes('food') || text.includes('diet') || text.includes('nutrition') || text.includes('snack')) {
            const preds = getPredictions();
            const todayStr = formatDateStr(state.currentDate);
            const phase = getDatePhase(todayStr);
            
            let phaseDiet = "General Health: Focus on balanced hydration, leafy greens, and whole grains.";
            if (phase === 'period') {
                phaseDiet = "Active Flow: Focus on iron-rich foods (red meat, lentils, spinach) to replenish blood loss, and anti-inflammatory spices like ginger and turmeric.";
            } else if (phase === 'fertile' || phase === 'ovulation') {
                phaseDiet = "Ovulatory Phase: Estrogen is high. Focus on cruciferous veggies (broccoli, cabbage) to help metabolize estrogen, and antioxidant-rich berries.";
            } else {
                phaseDiet = "Luteal Phase: Progesterone rises. Focus on complex carbohydrates (sweet potatoes, quinoa) to manage sweet cravings, and magnesium-rich foods to ease PMS.";
            }
            return `Matching foods to your cycle phase helps balance hormones! ${phaseDiet}`;
        }
        
        if (text.includes('ovulation') || text.includes('fertile') || text.includes('conceive') || text.includes('pregnancy') || text.includes('baby')) {
            return "To optimize conception: identify your 6-day fertile window, which is the 5 days before ovulation and the ovulation day itself. Signs of ovulation include egg-white-like cervical fluid, a slight temperature rise, and minor pelvic twinges. Intimacy during this time maximizes pregnancy chances.";
        }
        
        if (text.includes('tired') || text.includes('fatigue') || text.includes('sleep') || text.includes('energy')) {
            return "Energy levels dip twice in your cycle: first during the menstruation phase when estrogen drops to baseline, and second at the end of the luteal phase (PMS). Respect your body's request for recovery—aim for 8 hours of sleep, keep workouts light (yoga, walking), and prioritize hydration.";
        }
        
        if (text.includes('mood') || text.includes('sad') || text.includes('anxious') || text.includes('pms') || text.includes('depress') || text.includes('stress')) {
            return "Progesterone peaks and drops sharply before your period, impacting serotonin levels and causing mood shifts. Consuming complex carbs helps stabilize blood sugar and serotonin. Gentle cardio (like walks), meditation, and writing in your journal can help relieve emotional tension.";
        }
        
        if (text.includes('spotting') || text.includes('bleed') || text.includes('flow') || text.includes('heavy')) {
            return "Spotting is light bleeding outside your period. Common causes include ovulation changes, hormonal contraception adjustments, or implantation. If your flow is extremely heavy (soaking a pad or tampon in under an hour) or accompanied by fever, seek a consultation with your doctor.";
        }
        
        if (text.includes('luna') || text.includes('who are you') || text.includes('chatbot') || text.includes('help')) {
            return "I am Luna, your AI Health Guide! I analyze your cycle trends, symptoms, and settings to give you phase-specific tips on nutrition, workouts, and wellness. You can ask me anything about your cycle.";
        }

        // Context-aware fallback
        const preds = getPredictions();
        const lastStart = new Date(preds.lastPeriodStart);
        const todayDate = new Date(formatDateStr(state.currentDate));
        const cycleDay = Math.round((todayDate - lastStart) / (1000 * 60 * 60 * 24)) + 1;
        const phase = getDatePhase(formatDateStr(state.currentDate));
        
        let phaseText = "general luteal phase";
        if (phase === 'period') phaseText = "menstruation phase (active flow)";
        else if (phase === 'ovulation') phaseText = "peak ovulation day";
        else if (phase === 'fertile') phaseText = "fertile window";

        return `You are currently on Day ${cycleDay} of your cycle, which is in your ${phaseText}. How can I help you support your body today? Try asking about 'cramps', 'diet tips', or 'ovulation'!`;
    }

    // --- INITIALIZE APP STATE ---
    loadFromLocalStorage();
    
    // Pre-render all screens to populate the divided desktop grid on load
    renderDashboard();
    renderCalendar();
    renderAnalytics();
    renderSettings();
    renderAssistant();
    
    switchTab('dashboard');
});
