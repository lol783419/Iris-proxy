const mc = require('minecraft-protocol');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const statsFormatter = require('./stats_formatter');

// All runtime files live in %APPDATA%\Iris so the exe is fully portable
const IRIS_DIR = path.join(process.env.APPDATA || process.cwd(), 'Iris');
if (!fs.existsSync(IRIS_DIR)) fs.mkdirSync(IRIS_DIR, { recursive: true });

const CONFIG_FILE = path.join(IRIS_DIR, 'proxy_config.json');
const AUTH_FOLDER = path.join(IRIS_DIR, 'proxy_auth');

// Default config
let config = {
    apiKey: null,
    urchinApiKey: null,
    seraphApiKey: null,
    trackerEnabled: true,
    cookieEnabled: true,
    mode: 'current', // 'current' or 'overall'
    trackedPlayers: {}, // Refreshed from tracker server every 5 minutes
    hiddenPlayers: [] // List of player names to hide from alerts
};

// Load config from file
function loadConfig() {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            config = { ...config, ...JSON.parse(data) };
            console.log('[Proxy] Config loaded');
        }
    } catch (error) {
        console.log('[Proxy] Failed to load config:', error.message);
    }
}

// Save config to file
function saveConfig() {
    try {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    } catch (error) {
        console.log('[Proxy] Failed to save config:', error.message);
    }
}

// Load config on startup
loadConfig();

// Fetch and cache the tracked players list from the tracker server
async function refreshTrackedPlayers() {
    try {
        const res = await axios.get(`${TRACKER_SERVER}/tracked-players`, { timeout: 5000 });
        config.trackedPlayers = res.data || {};
        console.log(`[Proxy] Tracked players refreshed: ${Object.keys(config.trackedPlayers).length} entries`);
    } catch (e) {
        console.log('[Proxy] Could not refresh tracked players:', e.message);
    }
}

// Fetch Urchin tags for a username
async function fetchUrchinTags(username) {
    if (!config.urchinApiKey) return null;
    try {
        const res = await axios.get(
            `https://urchin.ws/player/${username}?key=${config.urchinApiKey}&sources=GAME,MANUAL,PARTY,CHAT`,
            { timeout: 3000 }
        );
        if (res.status !== 200 || !res.data?.tags) return null;
        let isCheater = false, isSniper = false;
        for (const t of res.data.tags) {
            const type = (t.type || '').toLowerCase();
            if (type.includes('cheat') || type.includes('hack')) isCheater = true;
            else if (type.includes('snip')) isSniper = true;
        }
        if (!isCheater && !isSniper) return null;
        return { isCheater, isSniper, source: 'Urchin' };
    } catch (e) {
        if (e.response?.status === 401 || e.response?.status === 403)
            console.log('[Proxy] Urchin API key invalid');
        return null;
    }
}

// Fetch Seraph blacklist tags for a UUID
async function fetchSeraphTags(uuid) {
    if (!config.seraphApiKey) return null;
    try {
        const cleanUuid = uuid.replace(/-/g, '');
        const res = await axios.get(
            `https://api.seraph.si/${cleanUuid}/blacklist?key=${config.seraphApiKey}`,
            { timeout: 3000 }
        );
        if (res.status !== 200) return null;
        const data = res.data?.data?.blacklist;
        if (!data || String(data.tagged).toLowerCase() !== 'true') return null;
        const rt = (data.report_type || '').toLowerCase();
        return { isCheater: !rt.includes('snip'), isSniper: rt.includes('snip'), source: 'Seraph' };
    } catch (e) {
        if (e.response?.status === 401 || e.response?.status === 403)
            console.log('[Proxy] Seraph API key invalid');
        return null;
    }
}

// Initial tracked players fetch (server may not be up yet, so errors are silent)
// Also refresh every 5 minutes to pick up /add and /remove changes
refreshTrackedPlayers().catch(() => {});
setInterval(() => refreshTrackedPlayers().catch(() => {}), 5 * 60 * 1000);

// Gamemode to /play command mapping
const GAMEMODE_TO_PLAY_COMMAND = {
    'bridge1': '/play duels_bridge_duel',
    'bridge2': '/play duels_bridge_doubles',
    'bridge3': '/play duels_bridge_threes',
    'bridge4': '/play duels_bridge_four',
    'uhc1': '/play duels_uhc_duel',
    'uhc2': '/play duels_uhc_doubles',
    'uhc4': '/play duels_uhc_four',
    'uhcdm': '/play duels_uhc_meetup',
    'classic1': '/play duels_classic_duel',
    'classic2': '/play duels_classic_doubles',
    'sw1': '/play duels_sw_duel',
    'sw2': '/play duels_sw_doubles',
    'op1': '/play duels_op_duel',
    'op2': '/play duels_op_doubles',
    'bow': '/play duels_bow_duel',
    'sumo': '/play duels_sumo_duel',
    'boxing': '/play duels_boxing_duel',
    'nodebuff': '/play duels_potion_duel',
    'combo': '/play duels_combo_duel',
    'blitz': '/play duels_blitz_duel',
    'quake': '/play duels_quake_duel',
    'bowspleef': '/play duels_bowspleef_duel',
    'spleef': '/play duels_spleef_duel',
    'bedwars': '/play bedwars_two_one_duels',
    'bedrush': '/play bedwars_two_one_duels_rush',
    'arena': '/play duels_duel_arena',
    'mw': '/play duels_mw_duel',
    'parkour': '/play duels_parkour_eight'
};

// Proxy configuration
const PROXY_PORT = 25565;
const SERVER_HOST = 'mc.hypixel.net';
const SERVER_PORT = 25565;
const TRACKER_SERVER = 'http://52.207.226.202:3001';

console.log('='.repeat(50));
console.log('Iris - Duels Tracker Proxy');
console.log('='.repeat(50));
console.log('Starting proxy server...');
console.log(`Connect to: localhost:${PROXY_PORT}`);
console.log(`Data folder: ${IRIS_DIR}`);
console.log('='.repeat(50));

// Load favicon if present (64x64 PNG named iris_icon.png next to the exe)
let favicon = null;
try {
    const iconPath = path.join(process.cwd(), 'iris_icon.png');
    if (fs.existsSync(iconPath)) {
        const iconData = fs.readFileSync(iconPath);
        favicon = `data:image/png;base64,${iconData.toString('base64')}`;
        console.log('[Iris] Favicon loaded');
    }
} catch (e) {}

// Create the proxy server
const server = mc.createServer({
    'online-mode': true,
    host: '0.0.0.0',
    port: PROXY_PORT,
    version: '1.8.9',
    maxPlayers: 1,
    motd: '§b§lIris §r§7| Duels Tracker\n§f§lv1.0 OUT NOW',
    beforePing: (response, _client, callback) => {
        if (favicon) response.favicon = favicon;
        callback(null, response);
    }
});

// Handle new client connections
server.on('login', async (client) => {
    console.log(`[Proxy] ${client.username} connected to proxy`);

    try {
        // Get the client's actual UUID from Mojang to ensure skin loads properly
        let clientUuid = client.uuid;

        // If we don't have a valid UUID, fetch it from Mojang
        if (!clientUuid || clientUuid === '00000000-0000-0000-0000-000000000000') {
            try {
                const mojangResponse = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${client.username}`);
                clientUuid = mojangResponse.data.id;
                // Format UUID with dashes
                clientUuid = clientUuid.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
            } catch (error) {
                console.log(`[Proxy] Could not fetch UUID for ${client.username}, using default`);
            }
        }

        // Connect to Hypixel using the working pattern from deobfuscate_proxy
        const serverClient = mc.createClient({
            host: SERVER_HOST,
            port: SERVER_PORT,
            username: client.username,
            auth: 'microsoft',
            profilesFolder: AUTH_FOLDER,
            version: '1.8.9'
        });

        connectClient(client, serverClient);
    } catch (error) {
        console.log(`[Proxy] Error during connection setup:`, error.message);
        client.end('Connection failed. Please try again.');
    }
});

// Store reference to current connected client for webhook alerts
let connectedClient = null;
let connectedClientSendMessage = null;

function connectClient(client, initialServerClient) {
    let activeServerClient = initialServerClient;
    let reconnectAttempts = 0;
    const MAX_RECONNECT_ATTEMPTS = 3;

    // Track current game state
    let currentGameMode = null;
    let inGame = false;
    let gameOpponents = [];
    let lastPlayedMode = null;

    // Parse § color codes into Minecraft JSON chat components
    function parseColorCodes(text) {
        const colorMap = {
            '0': 'black', '1': 'dark_blue', '2': 'dark_green', '3': 'dark_aqua',
            '4': 'dark_red', '5': 'dark_purple', '6': 'gold', '7': 'gray',
            '8': 'dark_gray', '9': 'blue', 'a': 'green', 'b': 'aqua',
            'c': 'red', 'd': 'light_purple', 'e': 'yellow', 'f': 'white'
        };

        const parts = [];
        let currentText = '';
        let currentColor = null;
        let currentBold = false;

        for (let i = 0; i < text.length; i++) {
            if (text[i] === '§' && i + 1 < text.length) {
                const code = text[i + 1].toLowerCase();

                // Save current part if exists
                if (currentText) {
                    parts.push({
                        text: currentText,
                        color: currentColor,
                        bold: currentBold
                    });
                    currentText = '';
                }

                // Handle formatting codes
                if (code === 'l') {
                    currentBold = true;
                } else if (code === 'r') {
                    currentColor = null;
                    currentBold = false;
                } else if (colorMap[code]) {
                    currentColor = colorMap[code];
                    currentBold = false; // Reset formatting on color change
                }

                i++; // Skip the next character (the code)
            } else {
                currentText += text[i];
            }
        }

        // Add remaining text
        if (currentText) {
            parts.push({
                text: currentText,
                color: currentColor,
                bold: currentBold
            });
        }

        // Build JSON chat component
        if (parts.length === 0) return { text: '' };
        if (parts.length === 1) {
            const part = parts[0];
            const component = { text: part.text };
            if (part.color) component.color = part.color;
            // Always explicitly set bold to prevent inheritance
            component.bold = part.bold;
            return component;
        }

        // Multiple parts - use extra array
        const first = parts[0];
        const result = { text: first.text, extra: [] };
        if (first.color) result.color = first.color;
        // Always explicitly set bold to prevent inheritance
        result.bold = first.bold;

        for (let i = 1; i < parts.length; i++) {
            const part = parts[i];
            const component = { text: part.text };
            if (part.color) component.color = part.color;
            // Always explicitly set bold to prevent inheritance
            component.bold = part.bold;
            result.extra.push(component);
        }

        return result;
    }

    // Send a chat message to the client
    function sendClientMessage(message, color = 'yellow') {
        try {
            // Only send if client is in play state
            if (client.state !== 'play') return;

            // Parse § color codes if message contains them
            let chatComponent;
            if (message.includes('§')) {
                chatComponent = parseColorCodes(message);
            } else {
                chatComponent = {
                    text: message,
                    color: color
                };
            }

            client.write('chat', {
                message: JSON.stringify(chatComponent),
                position: 0
            });
        } catch (error) {
            console.log('[Proxy] Failed to send message:', error.message);
        }
    }

    // Store reference for alerts
    connectedClient = client;
    connectedClientSendMessage = sendClientMessage;

    // Connect to alerts WebSocket server
    connectAlertsWebSocket();

    // Start auto-displaying recents on the hour
    startRecentsAutoDisplay();

    // Flag to track if welcome message was sent
    let welcomeMessageSent = false;

    // Send welcome message once both connections are established
    function sendWelcomeMessage() {
        if (welcomeMessageSent) return;
        welcomeMessageSent = true;

        // Refresh tracked players in background on each connect
        refreshTrackedPlayers();

        setTimeout(() => {
            sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
            if (!config.apiKey) {
                sendClientMessage('§c⚠ §7No Hypixel API key set!', 'white');
                sendClientMessage('§8Use /api to get the link, then /setapi [key]', 'white');
            } else {
                sendClientMessage('§b§lIris §7✓ Connected', 'white');
                sendClientMessage('§8Type /help for commands', 'white');
            }
            if (!config.urchinApiKey)
                sendClientMessage('§e⚠ §7Urchin key not set — use §b/setuapi [key]', 'white');
            if (!config.seraphApiKey)
                sendClientMessage('§e⚠ §7Seraph key not set — use §b/setsapi [key]', 'white');
            sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');

            // Display queue watch after welcome message
            setTimeout(() => {
                displayQueueWatchOnJoin();
            }, 1500);
        }, 1000);
    }

    // Handle chat messages from client (commands)
    client.on('chat', async (packet) => {
        const message = packet.message;

        // Check if it's a proxy command
        if (message.startsWith('/')) {
            const args = message.slice(1).split(' ');
            const command = args[0].toLowerCase();

            switch (command) {
                case 'api':
                    sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                    sendClientMessage('§7Get your Hypixel API key here:', 'white');
                    sendClientMessage('§b https://developer.hypixel.net/dashboard', 'white');
                    sendClientMessage('§8Then use: /setapi [your-key-here]', 'white');
                    sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                    return; // Don't forward to server

                case 'setapi':
                    if (args.length < 2) {
                        sendClientMessage('§cUsage: /setapi [api-key]', 'white');
                        return;
                    }
                    const apiKey = args[1];
                    config.apiKey = apiKey;
                    saveConfig();
                    sendClientMessage('§b§l✓ §7Hypixel API key saved!', 'white');
                    return;

                case 'setuapi':
                    if (args.length < 2) {
                        sendClientMessage('§cUsage: /setuapi [key]', 'white');
                        return;
                    }
                    config.urchinApiKey = args[1];
                    saveConfig();
                    sendClientMessage('§b§l✓ §7Urchin API key saved!', 'white');
                    return;

                case 'setsapi':
                    if (args.length < 2) {
                        sendClientMessage('§cUsage: /setsapi [key]', 'white');
                        return;
                    }
                    config.seraphApiKey = args[1];
                    saveConfig();
                    sendClientMessage('§b§l✓ §7Seraph API key saved!', 'white');
                    return;

                case 'tracker':
                    config.trackerEnabled = !config.trackerEnabled;
                    saveConfig();
                    sendClientMessage(`§7Tracker notifications: ${config.trackerEnabled ? '§bON' : '§8OFF'}`, 'white');
                    return;

                case 'cookie':
                    config.cookieEnabled = !config.cookieEnabled;
                    saveConfig();
                    sendClientMessage(`§7Cookie notifications: ${config.cookieEnabled ? '§bON' : '§8OFF'}`, 'white');
                    return;

                case 'mode':
                    config.mode = config.mode === 'current' ? 'overall' : 'current';
                    saveConfig();
                    sendClientMessage(`§7Stats mode: §b${config.mode.toUpperCase()}`, 'white');
                    return;

                case 'hide':
                    if (args.length < 2) {
                        sendClientMessage('Usage: /hide [player]', 'red');
                        return;
                    }
                    const hidePlayer = args[1];
                    if (!config.hiddenPlayers) {
                        config.hiddenPlayers = [];
                    }

                    // Check if player is already hidden (case-insensitive)
                    const hideIndex = config.hiddenPlayers.findIndex(
                        name => name.toLowerCase() === hidePlayer.toLowerCase()
                    );

                    if (hideIndex >= 0) {
                        // Remove from hidden list
                        config.hiddenPlayers.splice(hideIndex, 1);
                        saveConfig();
                        sendClientMessage(`§a${hidePlayer} §7removed from hidden list`, 'green');
                    } else {
                        // Add to hidden list
                        config.hiddenPlayers.push(hidePlayer);
                        saveConfig();
                        sendClientMessage(`§c${hidePlayer} §7added to hidden list`, 'yellow');
                    }
                    return;

                case 'hidelist':
                    if (!config.hiddenPlayers || config.hiddenPlayers.length === 0) {
                        sendClientMessage('§7No players are currently hidden', 'gray');
                        return;
                    }
                    sendClientMessage('§f§l━━━━━━━━ §b§lHIDDEN PLAYERS §f§l━━━━━━━━', 'white');
                    config.hiddenPlayers.forEach((name, index) => {
                        sendClientMessage(`§8${index + 1}. §7${name}`, 'white');
                    });
                    sendClientMessage(`§8Total: §b${config.hiddenPlayers.length} §8hidden`, 'white');
                    sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                    return;

                case 'rq':
                    if (!lastPlayedMode) {
                        sendClientMessage('§cNo recent gamemode detected!', 'red');
                        sendClientMessage('§7Play a duels game first, then use /rq to re-queue', 'gray');
                        return;
                    }
                    const playCommand = GAMEMODE_TO_PLAY_COMMAND[lastPlayedMode];
                    if (!playCommand) {
                        sendClientMessage(`§cCannot re-queue gamemode: ${lastPlayedMode}`, 'red');
                        return;
                    }
                    sendClientMessage(`§aRe-queueing §6${statsFormatter.getGamemodeDisplayName(lastPlayedMode)}§a...`, 'green');
                    // Send the play command to the server
                    activeServerClient.write('chat', { message: playCommand });
                    return;

                case 'recents':
                    // Fetch and display recents
                    try {
                        // Check if we need to refresh cache (empty or no API key was set before)
                        const needsRefresh = recentsCache.sniperRecents.length === 0 && recentsCache.statsRecents.length === 0;

                        if (needsRefresh || !config.apiKey) {
                            // Fetch fresh data from server
                            const response = await axios.get(`${TRACKER_SERVER}/recents`, {
                                timeout: 5000
                            });
                            const recents = response.data;

                            if ((!recents.sniperRecents || recents.sniperRecents.length === 0) &&
                                (!recents.statsRecents || recents.statsRecents.length === 0)) {
                                sendClientMessage('§cNo recents data available', 'red');
                                sendClientMessage('§7Recents are updated hourly by the tracker', 'gray');
                                return;
                            }

                            if (!config.apiKey) {
                                sendClientMessage('§eNo API key set - showing simplified recents', 'yellow');
                                sendClientMessage('§7Use /setapi to enable rank colors', 'gray');
                            }

                            // Refresh cache with API data
                            recentsCache.sniperRecents = [];
                            recentsCache.statsRecents = [];

                            if (recents.sniperRecents && recents.sniperRecents.length > 0) {
                                for (const player of recents.sniperRecents) {
                                    const formatted = await formatRecentsPlayerData(player);
                                    recentsCache.sniperRecents.push(formatted);
                                }
                            }

                            if (recents.statsRecents && recents.statsRecents.length > 0) {
                                for (const player of recents.statsRecents) {
                                    const formatted = await formatRecentsPlayerData(player);
                                    recentsCache.statsRecents.push(formatted);
                                }
                            }

                            recentsCache.lastUpdated = Date.now();
                        }

                        // Display the cached data
                        sendClientMessage('§f§l━━━━━━━━━ §b§lHOURLY RECENTS §f§l━━━━━━━━━', 'white');

                        if (recentsCache.sniperRecents.length > 0) {
                            sendClientMessage('§4§l🎯 SNIPERS - LAST HOUR', 'white');
                            displayRecentsPlayers(recentsCache.sniperRecents, sendClientMessage);
                        }

                        sendClientMessage('', 'white'); // Blank line

                        if (recentsCache.statsRecents.length > 0) {
                            sendClientMessage('§c§l📊 STATS PLAYERS - LAST HOUR', 'white');
                            displayRecentsPlayers(recentsCache.statsRecents, sendClientMessage);
                        }

                        sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                    } catch (error) {
                        sendClientMessage('§cFailed to fetch recents', 'red');
                        sendClientMessage('§7The tracker server may be offline', 'gray');
                        console.log('[Recents] Error:', error.message);
                    }
                    return;

                case 'status':
                    if (args.length < 2) {
                        sendClientMessage('Usage: /status [player]', 'red');
                        return;
                    }
                    const statusPlayer = args[1];
                    checkPlayerStatus(statusPlayer, sendClientMessage);
                    return;

                case 'help':
                    sendClientMessage('§f§l━━━━━━━━━━ §b§lIRIS COMMANDS§f§l ━━━━━━━━━━', 'white');
                    sendClientMessage('§7/api §8- Get Hypixel API key link', 'white');
                    sendClientMessage('§7/setapi §8[key] - Set Hypixel API key', 'white');
                    sendClientMessage('§7/setuapi §8[key] - Set Urchin API key', 'white');
                    sendClientMessage('§7/setsapi §8[key] - Set Seraph API key', 'white');
                    sendClientMessage('§7/sc §8[name] [mode] - Check player stats', 'white');
                    sendClientMessage('§7  Modes §81v1: §8overall, bridge1, uhc1,', 'white');
                    sendClientMessage('§8    classic1, op1, sw1, bow, blitz, sumo,', 'white');
                    sendClientMessage('§8    mw, boxing, nodebuff, combo, parkour,', 'white');
                    sendClientMessage('§8    quake, spleef, bowspleef, arena, bedwars,', 'white');
                    sendClientMessage('§8    bedrush, uhcdm', 'white');
                    sendClientMessage('§7  Modes §8Teams: §8bridge2-4, uhc2/4, classic2, sw2, op2', 'white');
                    sendClientMessage('§7/rq §8- Re-queue last played gamemode', 'white');
                    sendClientMessage('§7/status §8[player] - Check player online status', 'white');
                    sendClientMessage('§7/recents §8- Show hourly tracker recents', 'white');
                    sendClientMessage('§7/tracker §8- Toggle tracker notifications', 'white');
                    sendClientMessage('§7/cookie §8- Toggle cookie notifications', 'white');
                    sendClientMessage('§7/mode §8- Toggle overall/current stats', 'white');
                    sendClientMessage('§7/hide §8[player] - Hide/unhide player alerts', 'white');
                    sendClientMessage('§7/hidelist §8- Show hidden players', 'white');
                    sendClientMessage('§7/help §8- Show this help message', 'white');
                    sendClientMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                    return;

                case 'sc':
                    if (args.length < 2) {
                        sendClientMessage('Usage: /sc [name] [mode]', 'red');
                        sendClientMessage('Mode is optional (default: overall)', 'gray');
                        return;
                    }
                    const playerName = args[1];
                    const mode = args.length > 2 ? args[2].toLowerCase() : 'overall';

                    // Validate gamemode
                    if (!statsFormatter.isValidGamemode(mode)) {
                        sendClientMessage(`§cError: Invalid gamemode "${mode}"`, 'red');
                        sendClientMessage('§7Valid modes: overall, bridge, bridge1-4, uhc, sw, classic, op, etc.', 'gray');
                        sendClientMessage('§7Use /help to see all available modes', 'gray');
                        return;
                    }

                    checkPlayerStats(playerName, mode, sendClientMessage);
                    return;
            }
        }

        // Forward all other messages to server
        activeServerClient.write('chat', packet);
    });

    // Track if connected to server
    let serverConnected = false;

    function bindServerClient(sc) {
        sc.on('login', () => {
            if (sc !== activeServerClient) return;
            if (!serverConnected) {
                console.log(`[Proxy] Successfully connected to Hypixel`);
                serverConnected = true;
                reconnectAttempts = 0;
            }
        });

        // Forward packets from server to client
        sc.on('packet', (data, meta) => {
            if (sc !== activeServerClient) return;

            // keep_alive is handled internally by minecraft-protocol — forwarding it
            // causes a duplicate response to Hypixel which triggers disconnects
            if (meta.name === 'keep_alive') return;

            // Relay kick reason to player before Hypixel drops the connection
            if (meta.name === 'kick_disconnect') {
                try {
                    const reason = JSON.parse(data.reason);
                    const kickText = extractText(reason);
                    sendClientMessage(`§cKicked: §7${kickText}`, 'red');
                } catch (e) {}
                return;
            }

            if (meta.name === 'chat') {
                const message = data.message;

                // Try to parse the message
                try {
                    const parsed = JSON.parse(message);
                    const text = extractText(parsed);

                    // Detect game start and extract opponents
                    detectGameStart(text, sendClientMessage, {
                        currentGameMode,
                        inGame,
                        gameOpponents,
                        setGameMode: (mode) => {
                            currentGameMode = mode;
                            // Also save as last played mode for /rq command
                            if (mode) lastPlayedMode = mode;
                        },
                        setInGame: (state) => { inGame = state; },
                        setOpponents: (opponents) => { gameOpponents = opponents; },
                        setLastPlayedMode: (mode) => { lastPlayedMode = mode; }
                    });

                } catch (error) {
                    // Not JSON, ignore
                }
            }

            // Forward packet to client only if both are in play state
            if (client.state === 'play' && meta.state === 'play') {
                try {
                    client.write(meta.name, data);
                } catch (error) {
                    // Silently ignore forwarding errors to prevent disconnections
                    // Only log critical errors
                    if (error.code !== 'ECONNABORTED' && error.code !== 'ECONNRESET') {
                        console.log(`[Proxy] Error forwarding ${meta.name}:`, error.message);
                    }
                }

                // Send welcome message once after joining
                if (meta.name === 'login' && !welcomeMessageSent) {
                    sendWelcomeMessage();
                }
            }
        });

        sc.on('end', () => {
            if (sc !== activeServerClient) return;
            console.log('[Proxy] Disconnected from Hypixel');
            serverConnected = false;

            if (!client.ended && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
                reconnectAttempts++;
                sendClientMessage(`§eReconnecting to Hypixel... (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`, 'yellow');
                setTimeout(() => {
                    if (client.ended) return;
                    try {
                        const newSc = mc.createClient({
                            host: SERVER_HOST,
                            port: SERVER_PORT,
                            username: client.username,
                            auth: 'microsoft',
                            profilesFolder: AUTH_FOLDER,
                            version: '1.8.9'
                        });
                        activeServerClient = newSc;
                        bindServerClient(newSc);
                    } catch (e) {
                        console.log('[Proxy] Reconnect failed:', e.message);
                        if (!client.ended) client.end('Lost connection to Hypixel.');
                    }
                }, 3000);
            } else {
                if (!client.ended) client.end('Lost connection to Hypixel.');
            }
        });

        sc.on('error', (error) => {
            if (sc !== activeServerClient) return;
            if (error.code !== 'ECONNRESET' && error.code !== 'ECONNABORTED' && error.code !== 'ETIMEDOUT') {
                console.log('[Proxy] Server error:', error.message);
            }
            // 'end' will fire after error and handle reconnect logic
        });
    }

    // Forward packets from client to server
    client.on('packet', (data, meta) => {
        if (meta.name === 'chat') {
            // Already handled in 'chat' event
            return;
        }

        // keep_alive responses are auto-handled by minecraft-protocol on both ends
        if (meta.name === 'keep_alive') return;

        if (activeServerClient.state === 'play' && meta.state === 'play') {
            try {
                activeServerClient.write(meta.name, data);
            } catch (error) {
                // Silently ignore forwarding errors to prevent disconnections
                if (error.code !== 'ECONNABORTED' && error.code !== 'ECONNRESET') {
                    console.log(`[Proxy] Error forwarding client packet ${meta.name}:`, error.message);
                }
            }
        }
    });

    // Handle disconnections
    client.on('end', () => {
        console.log(`[Proxy] ${client.username} disconnected from proxy`);
        // Clear alert references and stop WebSocket
        connectedClient = null;
        connectedClientSendMessage = null;
        disconnectAlertsWebSocket();
        stopRecentsAutoDisplay();
        if (activeServerClient && !activeServerClient.ended) {
            activeServerClient.end();
        }
    });

    client.on('error', (error) => {
        if (error.code !== 'ECONNRESET' && error.code !== 'ECONNABORTED') {
            console.log('[Proxy] Client error:', error.message);
        }
        if (activeServerClient && !activeServerClient.ended) {
            try { activeServerClient.end(); } catch (e) {}
        }
    });

    bindServerClient(activeServerClient);
}

// Helper function to extract text from chat JSON
function extractText(obj) {
    if (typeof obj === 'string') return obj;
    if (obj.text) return obj.text;
    if (obj.extra) {
        return obj.extra.map(extractText).join('');
    }
    return '';
}

// Detect game start from server messages
async function detectGameStart(text, sendMessage, state) {
    // Detect opponent in 1v1 games (ignore rank prefixes like [MVP++], [VIP+], etc.)
    const opponentMatch = text.match(/Opponent: (?:\[[^\]]+\] )?(\w+)/);
    if (opponentMatch) {
        const opponentName = opponentMatch[1];

        // Determine game mode from recent messages or context
        // For now, check the current game mode if it was detected
        const mode = state.currentGameMode || 'overall';

        // Check opponent stats
        if (config.apiKey) {
            await checkPlayerStatsAuto(opponentName, mode, sendMessage);
        }
        return;
    }

    // Detect opponents in team games (2v2, 3v3, 4v4) - "Opponents: [rank] name1, [rank] name2, ..."
    const opponentsMatch = text.match(/Opponents: (.+)/);
    if (opponentsMatch) {
        const opponentsText = opponentsMatch[1];

        // Split by comma and extract player names (ignore rank prefixes)
        const opponentNames = opponentsText.split(',').map(opponent => {
            // Remove rank prefix like [MVP++], [VIP+], etc.
            const nameMatch = opponent.trim().match(/(?:\[[^\]]+\] )?(\w+)/);
            return nameMatch ? nameMatch[1] : null;
        }).filter(name => name !== null);

        // Determine game mode from recent messages or context
        const mode = state.currentGameMode || 'overall';

        // Check stats for each opponent
        if (config.apiKey && opponentNames.length > 0) {
            for (const opponentName of opponentNames) {
                await checkPlayerStatsAuto(opponentName, mode, sendMessage);
            }
        }
        return;
    }

    // Detect teammates (for 2v2, 4v4 games) - also ignore rank prefixes
    const teammateMatch = text.match(/Teammate: (?:\[[^\]]+\] )?(\w+)/);
    if (teammateMatch) {
        // We have a teammate, so this is a team game
        // Opponents will be detected differently
        return;
    }

    // Detect game mode from server messages
    // Pattern: "Bridge Duel" = solo, "Bridge Doubles" = 2v2, "Bridge 3v3", "Bridge Teams" = 4v4

    // Bridge modes
    if (text.includes('Bridge 3v3')) {
        state.setGameMode('bridge3');
    } else if (text.includes('Bridge Teams')) {
        state.setGameMode('bridge4');
    } else if (text.includes('Bridge Doubles')) {
        state.setGameMode('bridge2');
    } else if (text.includes('Bridge Duel')) {
        state.setGameMode('bridge1');
    }
    // UHC modes
    else if (text.includes('UHC Teams')) {
        state.setGameMode('uhc4');
    } else if (text.includes('UHC Doubles')) {
        state.setGameMode('uhc2');
    } else if (text.includes('UHC Deathmatch')) {
        state.setGameMode('uhcdm');
    } else if (text.includes('UHC Duel')) {
        state.setGameMode('uhc1');
    }
    // Classic modes
    else if (text.includes('Classic Doubles')) {
        state.setGameMode('classic2');
    } else if (text.includes('Classic Duel')) {
        state.setGameMode('classic1');
    }
    // SkyWars modes
    else if (text.includes('SkyWars Doubles') || text.includes('SW Doubles')) {
        state.setGameMode('sw2');
    } else if (text.includes('SkyWars Duel') || text.includes('SW Duel')) {
        state.setGameMode('sw1');
    }
    // OP modes
    else if (text.includes('OP Doubles')) {
        state.setGameMode('op2');
    } else if (text.includes('OP Duel')) {
        state.setGameMode('op1');
    }
    // Other solo modes
    else if (text.includes('Sumo Duel')) {
        state.setGameMode('sumo');
    } else if (text.includes('Bow Duel')) {
        state.setGameMode('bow');
    } else if (text.includes('Blitz Duel')) {
        state.setGameMode('blitz');
    } else if (text.includes('MegaWalls Duel') || text.includes('MW Duel')) {
        state.setGameMode('mw');
    } else if (text.includes('Boxing Duel')) {
        state.setGameMode('boxing');
    } else if (text.includes('NoDebuff Duel')) {
        state.setGameMode('nodebuff');
    } else if (text.includes('Combo Duel')) {
        state.setGameMode('combo');
    } else if (text.includes('Parkour Duel')) {
        state.setGameMode('parkour');
    } else if (text.includes('Quake Duel')) {
        state.setGameMode('quake');
    } else if (text.includes('Spleef Duel')) {
        state.setGameMode('spleef');
    } else if (text.includes('Bow Spleef')) {
        state.setGameMode('bowspleef');
    } else if (text.includes('Duel Arena')) {
        state.setGameMode('arena');
    } else if (text.includes('BedWars Duel')) {
        state.setGameMode('bedwars');
    } else if (text.includes('Bed Rush Duel')) {
        state.setGameMode('bedrush');
    }

    // Detect game start
    if (text.includes('has started!')) {
        state.setInGame(true);
        // Save the last played mode for /rq command
        if (state.currentGameMode) {
            state.setLastPlayedMode(state.currentGameMode);
        }
        sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gold');
        sendMessage('§aGame started! §7Fetching opponent stats...', 'white');
        sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gold');
    }

    // Detect game end
    if (text.includes('Winner:') || text.includes('Winners:')) {
        state.setInGame(false);
        state.setOpponents([]);
        state.setGameMode(null);
    }
}

// Format recents player data with rank info (cached per hour)
async function formatRecentsPlayerData(playerData) {
    // Check if API key is set
    if (!config.apiKey) {
        console.log('[Recents] No API key set - cannot format player data');
        return {
            username: playerData.username,
            timestamp: playerData.timestamp,
            formatted: null
        };
    }

    try {
        // Get UUID from username if not provided
        let cleanUuid = playerData.uuid ? playerData.uuid.replace(/-/g, '') : null;

        if (!cleanUuid) {
            // Fetch UUID from Mojang API
            const mojangResponse = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${playerData.username}`, {
                timeout: 3000
            });
            cleanUuid = mojangResponse.data.id;
        }

        if (!cleanUuid) {
            console.log(`[Recents] Could not get UUID for ${playerData.username}`);
            return {
                username: playerData.username,
                timestamp: playerData.timestamp,
                formatted: null
            };
        }

        // Get player info from Hypixel API
        const response = await axios.get(`https://api.hypixel.net/player?key=${config.apiKey}&uuid=${cleanUuid}`, {
            timeout: 3000
        });

        if (!response.data.success || !response.data.player) {
            console.log(`[Recents] Player not found: ${playerData.username}`);
            // Player not found, return simple format
            return {
                username: playerData.username,
                timestamp: playerData.timestamp,
                formatted: null
            };
        }

        const player = response.data.player;

        // Get rank prefix
        const rankPrefix = statsFormatter.formatRank(player);

        // Get username color based on rank (matches bracket color, or gray for no rank)
        const usernameColor = getUsernameColorFromRank(rankPrefix);

        // Get network level
        const networkExp = player.networkExp || 0;
        const networkLevel = Math.floor(Math.sqrt(networkExp + 15312.5) - 88.38);
        const levelColor = getNetworkLevelColor(networkLevel);

        console.log(`[Recents] Formatted ${playerData.username} - Rank: ${rankPrefix || 'none'}, Color: ${usernameColor}`);

        // Store formatted data
        return {
            username: playerData.username,
            timestamp: playerData.timestamp,
            formatted: {
                rankPrefix,
                usernameColor,
                networkLevel,
                levelColor
            }
        };

    } catch (error) {
        // On error, return simple format with detailed error info
        if (error.response) {
            console.log(`[Recents] Error formatting ${playerData.username}: HTTP ${error.response.status} - ${JSON.stringify(error.response.data)}`);
        } else {
            console.log(`[Recents] Error formatting ${playerData.username}: ${error.message}`);
        }
        return {
            username: playerData.username,
            timestamp: playerData.timestamp,
            formatted: null
        };
    }
}

// Display recents players using cached formatted data
function displayRecentsPlayers(players, sendMessage) {
    if (!players || players.length === 0) {
        sendMessage('§8No players spotted in the last hour', 'white');
        return;
    }

    for (const playerData of players) {
        const time = formatTimestamp(playerData.timestamp);

        if (playerData.formatted) {
            const { rankPrefix, usernameColor } = playerData.formatted;
            sendMessage(`§7→ ${rankPrefix}${usernameColor}${playerData.username} §8at ${time}`, 'white');
        } else {
            sendMessage(`§7→ §f${playerData.username} §8at ${time}`, 'white');
        }
    }
}

// Format Unix timestamp to HH:MM format
function formatTimestamp(unixTimestamp) {
    const date = new Date(unixTimestamp);
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
}

// Extract username color from rank prefix (matches bracket color)
function getUsernameColorFromRank(rankPrefix) {
    if (!rankPrefix || rankPrefix.trim() === '') {
        return '§7'; // No rank = gray
    }

    // Extract the first color code from the rank prefix (bracket color)
    // Examples: "§6[MVP§0++§6] " -> §6, "§b[MVP] " -> §b, "§a[VIP] " -> §a
    const colorMatch = rankPrefix.match(/§([0-9a-f])/);
    if (colorMatch) {
        return `§${colorMatch[1]}`;
    }

    // Default to gray if no color found
    return '§7';
}

// Get network level color based on level
function getNetworkLevelColor(level) {
    if (level >= 300) return '§c'; // Red
    if (level >= 250) return '§6'; // Gold
    if (level >= 200) return '§5'; // Purple
    if (level >= 150) return '§d'; // Light purple
    if (level >= 100) return '§b'; // Aqua
    if (level >= 50) return '§a'; // Green
    return '§7'; // Gray
}

// Auto check player stats (used when game starts)
async function checkPlayerStatsAuto(username, detectedMode, sendMessage) {
    if (!config.apiKey) return;

    const mode = config.mode === 'overall' ? 'overall' : (detectedMode || 'overall');

    try {
        const mojangResponse = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${username}`);
        const uuid = mojangResponse.data.id;
        const cleanUuid = uuid.replace(/-/g, '').toLowerCase();

        // Run tag checks in parallel with Hypixel fetch
        const [hypixelResponse, urchinResult, seraphResult] = await Promise.all([
            axios.get(`https://api.hypixel.net/player?key=${config.apiKey}&uuid=${uuid}`),
            fetchUrchinTags(username),
            fetchSeraphTags(uuid)
        ]);

        const data = hypixelResponse.data;
        if (!data.success || !data.player) {
            sendMessage(`§c${username} §7is nicked!`, 'yellow');
            return;
        }

        // Tracked player alert
        const trackedEntry = config.trackedPlayers[cleanUuid];
        if (trackedEntry) {
            const typeLabel = trackedEntry.type === 'snipers' ? '§4[SNIPER]' : '§c[STATS]';
            const tagPart = trackedEntry.tag ? ` §7(${trackedEntry.tag})` : '';
            sendMessage(`§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`, 'white');
            sendMessage(`§6⚠ TRACKED OPPONENT §f${typeLabel} §e${username}${tagPart}`, 'white');
            sendMessage(`§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`, 'white');
        }

        // Urchin tag alert
        if (urchinResult) {
            const label = urchinResult.isSniper ? '§6[SNIPER]' : '§c[CHEATER]';
            sendMessage(`§5Urchin §f${label} §e${username}`, 'white');
        }

        // Seraph tag alert
        if (seraphResult) {
            const label = seraphResult.isSniper ? '§6[SNIPER]' : '§c[CHEATER]';
            sendMessage(`§bSeraph §f${label} §e${username}`, 'white');
        }

        formatAndDisplayStats(data.player, username, mode, sendMessage);

    } catch (error) {
        if (error.response && error.response.status === 404) {
            sendMessage(`§c${username} §7is nicked!`, 'yellow');
        } else if (error.response && error.response.status === 429) {
            sendMessage(`§cAPI rate limited! Please wait...`, 'red');
        } else {
            console.log(`[Proxy] Failed to fetch stats for ${username}:`, error.message);
        }
    }
}

// Check player stats via Hypixel API
async function checkPlayerStats(username, mode, sendMessage) {
    if (!config.apiKey) {
        sendMessage('⚠ No API key set! Use /api then /setapi', 'red');
        return;
    }

    try {
        sendMessage(`Fetching stats for §b${username}§e...`, 'yellow');

        // Get UUID from username
        const mojangResponse = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${username}`);
        const uuid = mojangResponse.data.id;

        // Get player data from Hypixel
        const hypixelResponse = await axios.get(`https://api.hypixel.net/player?key=${config.apiKey}&uuid=${uuid}`);
        const data = hypixelResponse.data;

        if (!data.success || !data.player) {
            sendMessage(`§c${username} §eis nicked or has no data!`, 'yellow');
            return;
        }

        // Format and display stats
        formatAndDisplayStats(data.player, username, mode, sendMessage);

    } catch (error) {
        if (error.response && error.response.status === 404) {
            sendMessage(`§c${username} §eis nicked!`, 'yellow');
        } else {
            sendMessage(`Failed to fetch stats: ${error.message}`, 'red');
        }
    }
}

// Check player online status
async function checkPlayerStatus(username, sendMessage) {
    if (!config.apiKey) {
        sendMessage('⚠ No API key set! Use /api then /setapi', 'red');
        return;
    }

    try {
        sendMessage(`Checking status for §b${username}§e...`, 'yellow');

        // Get UUID from username
        const mojangResponse = await axios.get(`https://api.mojang.com/users/profiles/minecraft/${username}`);
        const uuid = mojangResponse.data.id;

        // Get player data for rank
        const playerResponse = await axios.get(`https://api.hypixel.net/player?key=${config.apiKey}&uuid=${uuid}`);
        const playerData = playerResponse.data;

        if (!playerData.success || !playerData.player) {
            sendMessage(`§c${username} §eis nicked or has no data!`, 'yellow');
            return;
        }

        // Get player status
        const statusResponse = await axios.get(`https://api.hypixel.net/status?key=${config.apiKey}&uuid=${uuid}`);
        const statusData = statusResponse.data;

        // Get rank and username color
        const rankPrefix = statsFormatter.formatRank(playerData.player);
        const usernameColor = getUsernameColorFromRank(rankPrefix);
        const displayName = playerData.player.displayname || username;

        // Format status message
        sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gray');

        if (!statusData.success) {
            // API is hidden
            sendMessage(`${rankPrefix}${usernameColor}${displayName}`, 'white');
            sendMessage('§eStatus: §cHidden', 'white');
        } else if (statusData.session && statusData.session.online) {
            // Player is online
            const session = statusData.session;
            const gameType = session.gameType || 'Unknown';
            const mode = session.mode || 'Unknown';
            const map = session.map || 'Unknown';

            sendMessage(`${rankPrefix}${usernameColor}${displayName}`, 'white');
            sendMessage(`§eStatus: §aOnline`, 'white');
            sendMessage(`§7Game: §b${formatGameType(gameType)}`, 'white');
            sendMessage(`§7Mode: §6${formatGameMode(mode)}`, 'white');
            sendMessage(`§7Map: §d${map}`, 'white');
        } else {
            // Player is offline
            sendMessage(`${rankPrefix}${usernameColor}${displayName}`, 'white');
            sendMessage('§eStatus: §7Offline', 'white');
        }

        sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gray');

    } catch (error) {
        if (error.response && error.response.status === 404) {
            sendMessage(`§c${username} §eis nicked!`, 'yellow');
        } else {
            sendMessage(`Failed to fetch status: ${error.message}`, 'red');
        }
    }
}

// Format game type for display
function formatGameType(gameType) {
    const gameTypes = {
        'DUELS': 'Duels',
        'BEDWARS': 'Bed Wars',
        'SKYWARS': 'SkyWars',
        'ARCADE': 'Arcade',
        'SURVIVAL_GAMES': 'Blitz SG',
        'BUILD_BATTLE': 'Build Battle',
        'MCGO': 'Cops and Crims',
        'HOUSING': 'Housing',
        'PROTOTYPE': 'Prototype',
        'MURDER_MYSTERY': 'Murder Mystery',
        'SKYBLOCK': 'SkyBlock',
        'UHC': 'UHC Champions',
        'SPEED_UHC': 'Speed UHC',
        'TNT_GAMES': 'TNT Games',
        'WALLS3': 'Mega Walls',
        'PAINTBALL': 'Paintball',
        'QUAKECRAFT': 'Quakecraft',
        'WALLS': 'Walls',
        'VAMPIREZ': 'VampireZ',
        'GINGERBREAD': 'Turbo Kart Racers',
        'ARENA': 'Arena Brawl',
        'LOBBY': 'Lobby'
    };
    return gameTypes[gameType] || gameType;
}

// Format game mode for display
function formatGameMode(mode) {
    // Duels modes
    if (mode.startsWith('DUELS_')) {
        const duelsMode = mode.replace('DUELS_', '').replace(/_/g, ' ');
        return duelsMode.toLowerCase().split(' ').map(word =>
            word.charAt(0).toUpperCase() + word.slice(1)
        ).join(' ');
    }

    // Other modes
    return mode.replace(/_/g, ' ').toLowerCase().split(' ').map(word =>
        word.charAt(0).toUpperCase() + word.slice(1)
    ).join(' ');
}

// Format and display player stats
function formatAndDisplayStats(player, username, mode, sendMessage) {
    const duels = player.stats?.Duels || {};

    // Use correct capitalization from API (displayname)
    const correctName = player.displayname || username;

    // Get stats for the specified mode
    const stats = statsFormatter.getGamemodeStats(duels, mode);
    const displayMode = statsFormatter.getGamemodeDisplayName(mode);

    // Get parent gamemode for title calculation (sub-gamemodes use parent stats)
    const parentMode = statsFormatter.getParentGamemode(mode);
    const parentStats = statsFormatter.getGamemodeStats(duels, parentMode);

    // Get title (tier with level) based on parent gamemode wins
    const tierType = statsFormatter.getTierType(parentMode);
    const title = statsFormatter.getTitle(parentStats.wins, tierType);

    // Get gamemode prefix for title (e.g., "Bridge" for bridge modes)
    const modePrefix = statsFormatter.getGamemodePrefix(mode);

    // Build full title with gamemode prefix if applicable
    let fullTitle;
    if (modePrefix) {
        // Add mode prefix with same color/bold as title (e.g., "Bridge Godlike III")
        // Capitalize Celestial, Divine, and Ascended
        const displayName = (title.name === 'Celestial' || title.name === 'Divine' || title.name === 'Ascended')
            ? title.name.toUpperCase()
            : title.name;
        fullTitle = `${title.color}${modePrefix} ${displayName}${title.level > 1 ? ' ' + toRomanLocal(title.level) : ''}`;
    } else {
        // No prefix for overall duels
        fullTitle = title.fullTitle;
    }

    // Get player rank
    const rankPrefix = statsFormatter.formatRank(player);

    // Get username color based on rank (matches bracket color, or gray for no rank)
    const usernameColor = getUsernameColorFromRank(rankPrefix);

    // Check if player is tagged (from tracker)
    let tag = '';
    if (config.trackedPlayers[player.uuid]) {
        const playerData = config.trackedPlayers[player.uuid];
        if (playerData.isStats) tag = ' §c[STATS]';
        if (playerData.isSniper) tag = ' §4[SNIPER]';
    }

    // Line 1: Tier + Name (with rank) + tag
    const line1 = `${fullTitle}§r ${rankPrefix}${usernameColor}${correctName}${tag}`;

    // Line 2: Wins / Losses / WLR
    const line2 = `§7Wins: §a${statsFormatter.formatNumber(stats.wins)} §7Losses: §c${statsFormatter.formatNumber(stats.losses)} §7WLR: §e${stats.wlr}`;

    // Line 3: WS / BWS
    const line3 = `§7WS: §b${statsFormatter.formatNumber(stats.ws)} §7BWS: §6${statsFormatter.formatNumber(stats.bws)}`;

    sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gray');
    sendMessage(line1, 'white');
    sendMessage(line2, 'white');
    sendMessage(line3, 'white');
    sendMessage('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'gray');
}

// Helper function for Roman numerals (local copy)
function toRomanLocal(num) {
    const romanNumerals = [
        { value: 50, numeral: 'L' },
        { value: 40, numeral: 'XL' },
        { value: 10, numeral: 'X' },
        { value: 9, numeral: 'IX' },
        { value: 5, numeral: 'V' },
        { value: 4, numeral: 'IV' },
        { value: 1, numeral: 'I' }
    ];

    let result = '';
    for (const { value, numeral } of romanNumerals) {
        while (num >= value) {
            result += numeral;
            num -= value;
        }
    }
    return result;
}

// Alerts WebSocket client
const ALERTS_WS_URL = `ws://52.207.226.202:3001`;
let alertsWs = null;
let alertsWsReconnectTimer = null;
let alertsWsReconnectDelay = 1000;

function connectAlertsWebSocket() {
    if (alertsWs && (alertsWs.readyState === WebSocket.OPEN || alertsWs.readyState === WebSocket.CONNECTING)) {
        return;
    }

    console.log('[Alerts] Connecting to alerts server via WebSocket...');

    try {
        const ws = new WebSocket(ALERTS_WS_URL);
        alertsWs = ws;

        ws.on('open', () => {
            if (alertsWs !== ws) return; // stale connection
            console.log('[Alerts] WebSocket connected');
            alertsWsReconnectDelay = 1000; // Reset backoff on success
            // Keepalive ping every 25s to prevent idle timeout
            const pingInterval = setInterval(() => {
                if (alertsWs !== ws || ws.readyState !== WebSocket.OPEN) {
                    clearInterval(pingInterval);
                    return;
                }
                ws.ping();
            }, 25000);
        });

        ws.on('message', (data) => {
            if (alertsWs !== ws) return; // stale connection
            try {
                const alert = JSON.parse(data.toString());
                processAlert(alert);
            } catch (e) {
                console.log('[Alerts] Failed to parse alert:', e.message);
            }
        });

        ws.on('close', () => {
            if (alertsWs !== ws) return; // stale - a newer connection already took over
            alertsWs = null;
            // Auto-reconnect if a client is still connected
            if (connectedClient) {
                scheduleAlertsReconnect();
            }
        });

        ws.on('error', (error) => {
            if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
                console.log('[Alerts] WebSocket error:', error.message);
            }
            // 'close' event will fire after error, triggering reconnect
        });
    } catch (e) {
        console.log('[Alerts] Failed to create WebSocket:', e.message);
        scheduleAlertsReconnect();
    }
}

function scheduleAlertsReconnect() {
    if (alertsWsReconnectTimer) return;
    alertsWsReconnectDelay = Math.min(alertsWsReconnectDelay * 2, 30000);
    alertsWsReconnectTimer = setTimeout(() => {
        alertsWsReconnectTimer = null;
        if (connectedClient) {
            connectAlertsWebSocket();
        }
    }, alertsWsReconnectDelay);
}

function disconnectAlertsWebSocket() {
    if (alertsWsReconnectTimer) {
        clearTimeout(alertsWsReconnectTimer);
        alertsWsReconnectTimer = null;
    }
    if (alertsWs) {
        console.log('[Alerts] Disconnecting WebSocket');
        alertsWs.close();
        alertsWs = null;
    }
}

// Function to process an alert
function processAlert(alert) {
    if (!connectedClient || !connectedClientSendMessage) {
        return;
    }

    // Check if player is hidden (case-insensitive)
    if (alert.player && config.hiddenPlayers) {
        const isHidden = config.hiddenPlayers.some(
            hiddenName => hiddenName.toLowerCase() === alert.player.toLowerCase()
        );
        if (isHidden) {
            return; // Skip this alert
        }
    }

    // Handle tracker notifications
    if (alert.type === 'tracker' && config.trackerEnabled) {
        const tag = alert.tag === 'SNIPER' ? '§4[SNIPER]' : '§c[STATS]';
        const playerTag = alert.playerTag ? ` §7(${alert.playerTag})` : '';
        let message;

        if (alert.action === 'joined') {
            if (alert.gamemode && alert.time) {
                message = `${tag} §e${alert.player}${playerTag} §7joined §6${alert.lobby}§7! Played §b${alert.gamemode} §7${alert.time}`;
            } else {
                message = `${tag} §e${alert.player}${playerTag} §7joined §6${alert.lobby}§7!`;
            }
        } else if (alert.action === 'left') {
            message = `${tag} §e${alert.player}${playerTag} §7left §6${alert.lobby}`;
        }

        if (message) {
            connectedClientSendMessage(message, 'white');
        }
    }

    // Handle cookie notifications
    if (alert.type === 'cookie' && config.cookieEnabled) {
        let message = `§6[COOKIE] §e${alert.player}`;

        if (alert.mode) {
            message += ` §7(${alert.mode})`;
        }

        if (alert.gamemode && alert.time) {
            message += ` §7- Played §b${alert.gamemode} §7${alert.time}`;
        }

        connectedClientSendMessage(message, 'white');
    }
}


// Auto-paste recents on the hour
let recentsCheckInterval = null;
let lastRecentsHour = -1;

// Cache for formatted recents data (refreshed each hour)
let recentsCache = {
    sniperRecents: [],
    statsRecents: [],
    lastUpdated: null
};

async function checkAndDisplayRecents() {
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();

    // Check if it's within the first 2 minutes of a new hour
    if (currentMinute <= 1 && currentHour !== lastRecentsHour) {
        lastRecentsHour = currentHour;

        console.log('[Recents] Auto-displaying hourly recents');

        try {
            const response = await axios.get(`${TRACKER_SERVER}/recents`, {
                timeout: 5000
            });
            const recents = response.data;

            // Clear old cache and fetch fresh data with API calls
            console.log('[Recents] Refreshing cache with API data...');
            recentsCache.sniperRecents = [];
            recentsCache.statsRecents = [];

            // Format sniper recents with API data
            if (recents.sniperRecents && recents.sniperRecents.length > 0) {
                for (const player of recents.sniperRecents) {
                    const formatted = await formatRecentsPlayerData(player);
                    recentsCache.sniperRecents.push(formatted);
                }
            }

            // Format stats recents with API data
            if (recents.statsRecents && recents.statsRecents.length > 0) {
                for (const player of recents.statsRecents) {
                    const formatted = await formatRecentsPlayerData(player);
                    recentsCache.statsRecents.push(formatted);
                }
            }

            recentsCache.lastUpdated = Date.now();
            console.log('[Recents] Cache refreshed');

            // Display the recents
            if ((recentsCache.sniperRecents.length > 0) || (recentsCache.statsRecents.length > 0)) {
                if (connectedClientSendMessage) {
                    connectedClientSendMessage('§f§l━━━━━━━━━ §b§lHOURLY RECENTS §f§l━━━━━━━━━', 'white');

                    // Display sniper recents
                    if (recentsCache.sniperRecents.length > 0) {
                        connectedClientSendMessage('§4§l🎯 SNIPERS - LAST HOUR', 'white');
                        displayRecentsPlayers(recentsCache.sniperRecents, connectedClientSendMessage);
                    }

                    connectedClientSendMessage('', 'white'); // Blank line

                    // Display stats recents
                    if (recentsCache.statsRecents.length > 0) {
                        connectedClientSendMessage('§c§l📊 STATS PLAYERS - LAST HOUR', 'white');
                        displayRecentsPlayers(recentsCache.statsRecents, connectedClientSendMessage);
                    }

                    connectedClientSendMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
                }
            }
        } catch (error) {
            // Silently fail - don't spam user if server is down
            console.log('[Recents] Error fetching/displaying recents:', error.message);
        }
    }
}

// Display queue watch on server join (one-time display of current recents)
async function displayQueueWatchOnJoin() {
    console.log('[QueueWatch] Displaying queue watch on join');

    try {
        const response = await axios.get(`${TRACKER_SERVER}/recents`, {
            timeout: 5000
        });
        const recents = response.data;

        // Format recents data with API calls
        const formattedSniperRecents = [];
        const formattedStatsRecents = [];

        // Format sniper recents with API data
        if (recents.sniperRecents && recents.sniperRecents.length > 0) {
            for (const player of recents.sniperRecents) {
                const formatted = await formatRecentsPlayerData(player);
                formattedSniperRecents.push(formatted);
            }
        }

        // Format stats recents with API data
        if (recents.statsRecents && recents.statsRecents.length > 0) {
            for (const player of recents.statsRecents) {
                const formatted = await formatRecentsPlayerData(player);
                formattedStatsRecents.push(formatted);
            }
        }

        // Display the queue watch
        if ((formattedSniperRecents.length > 0) || (formattedStatsRecents.length > 0)) {
            if (connectedClientSendMessage) {
                connectedClientSendMessage('§f§l━━━━━━━━━━━ §b§lQUEUE WATCH §f§l━━━━━━━━━━━', 'white');

                // Display sniper recents
                if (formattedSniperRecents.length > 0) {
                    connectedClientSendMessage('§4§l🎯 SNIPERS - LAST HOUR', 'white');
                    displayRecentsPlayers(formattedSniperRecents, connectedClientSendMessage);
                }

                connectedClientSendMessage('', 'white'); // Blank line

                // Display stats recents
                if (formattedStatsRecents.length > 0) {
                    connectedClientSendMessage('§c§l📊 STATS PLAYERS - LAST HOUR', 'white');
                    displayRecentsPlayers(formattedStatsRecents, connectedClientSendMessage);
                }

                connectedClientSendMessage('§f§l━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'white');
            }
        } else {
            console.log('[QueueWatch] No recents data to display');
        }
    } catch (error) {
        // Silently fail - don't spam user if server is down
        console.log('[QueueWatch] Error fetching/displaying queue watch:', error.message);
    }
}

function startRecentsAutoDisplay() {
    if (recentsCheckInterval) return; // Already running

    console.log('[Recents] Starting auto-display (checks every minute)');

    // Check every minute
    recentsCheckInterval = setInterval(checkAndDisplayRecents, 60000);
}

function stopRecentsAutoDisplay() {
    if (recentsCheckInterval) {
        console.log('[Recents] Stopping auto-display');
        clearInterval(recentsCheckInterval);
        recentsCheckInterval = null;
        lastRecentsHour = -1;
    }
}

server.on('error', (error) => {
    console.log('[Proxy] Server error:', error.message);
});

server.on('listening', () => {
    console.log('[Proxy] Server is listening');
});

// Graceful shutdown on SIGINT/SIGTERM
function gracefulShutdown(signal) {
    console.log(`[Proxy] ${signal} received, shutting down...`);
    disconnectAlertsWebSocket();
    if (connectedClient && !connectedClient.ended) {
        try { connectedClient.end('Proxy shutting down.'); } catch (e) {}
    }
    setTimeout(() => process.exit(0), 1000);
}
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Prevent unhandled async rejections from crashing the proxy process
process.on('unhandledRejection', (reason) => {
    console.log('[Proxy] Unhandled rejection (caught to prevent crash):', reason?.message || reason);
});

process.on('uncaughtException', (error) => {
    console.log('[Proxy] Uncaught exception (caught to prevent crash):', error.message);
});
