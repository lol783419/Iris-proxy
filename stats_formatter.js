// Hypixel Duels Title System (Completely rewritten)

// Roman numeral converter
function toRoman(num) {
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

// Title tier definitions (MODE SPECIFIC - Standard modes)
const MODE_SPECIFIC_TIERS = [
    { name: 'Rookie', color: '§8', start: 50, end: 90, increment: 10 },
    { name: 'Iron', color: '§f', start: 100, end: 220, increment: 30 },
    { name: 'Gold', color: '§6', start: 250, end: 450, increment: 50 },
    { name: 'Diamond', color: '§3', start: 500, end: 900, increment: 100 },
    { name: 'Master', color: '§2', start: 1000, end: 1800, increment: 200 },
    { name: 'Legend', color: '§4§l', start: 2000, end: 4400, increment: 600, bold: true },
    { name: 'Grandmaster', color: '§e§l', start: 5000, end: 9000, increment: 1000, bold: true },
    { name: 'Godlike', color: '§5§l', start: 10000, end: 22000, increment: 3000, bold: true },
    { name: 'Celestial', color: '§b§l', start: 25000, end: 45000, increment: 5000, bold: true },
    { name: 'Divine', color: '§d§l', start: 50000, end: 90000, increment: 10000, bold: true },
    { name: 'Ascended', color: '§c§l', start: 100000, end: 490000, increment: 10000, bold: true }
];

// HALVED mode tiers (bridge, parkour, boxing, nodebuff, megawalls)
const HALVED_TIERS = [
    { name: 'Rookie', color: '§8', start: 25, end: 45, increment: 5 },
    { name: 'Iron', color: '§f', start: 50, end: 110, increment: 15 },
    { name: 'Gold', color: '§6', start: 125, end: 225, increment: 25 },
    { name: 'Diamond', color: '§3', start: 250, end: 450, increment: 50 },
    { name: 'Master', color: '§2', start: 500, end: 900, increment: 100 },
    { name: 'Legend', color: '§4§l', start: 1000, end: 2200, increment: 300, bold: true },
    { name: 'Grandmaster', color: '§e§l', start: 2500, end: 4500, increment: 500, bold: true },
    { name: 'Godlike', color: '§5§l', start: 5000, end: 11000, increment: 1500, bold: true },
    { name: 'Celestial', color: '§b§l', start: 12500, end: 22500, increment: 2500, bold: true },
    { name: 'Divine', color: '§d§l', start: 25000, end: 45000, increment: 5000, bold: true },
    { name: 'Ascended', color: '§c§l', start: 50000, end: 245000, increment: 5000, bold: true }
];

// OVERALL tiers (2x mode specific)
const OVERALL_TIERS = MODE_SPECIFIC_TIERS.map(tier => ({
    ...tier,
    start: tier.start * 2,
    end: tier.end * 2,
    increment: tier.increment * 2
}));

// Get title based on wins
function getTitle(wins, tierType = 'standard') {
    let tiers;

    switch (tierType) {
        case 'halved':
            tiers = HALVED_TIERS;
            break;
        case 'overall':
            tiers = OVERALL_TIERS;
            break;
        default:
            tiers = MODE_SPECIFIC_TIERS;
    }

    // Find the appropriate tier
    let currentTier = null;
    let level = 0;

    for (const tier of tiers) {
        if (wins >= tier.start && wins <= tier.end) {
            currentTier = tier;
            // Calculate level within tier
            const winsIntoTier = wins - tier.start;
            level = Math.floor(winsIntoTier / tier.increment) + 1;
            break;
        } else if (wins > tier.end) {
            currentTier = tier; // Keep updating in case wins exceed all tiers
        }
    }

    // Handle players below first tier - return None
    if (wins < tiers[0].start) {
        return {
            name: 'None',
            color: '§7',
            level: null,
            fullTitle: '§7None',
            bold: false
        };
    }

    // Handle ascended specially (capped at L = 50)
    if (currentTier && currentTier.name === 'Ascended') {
        if (level > 50) level = 50;
    }

    const romanLevel = level > 1 ? ` ${toRoman(level)}` : '';
    // Capitalize Celestial, Divine, and Ascended
    const displayName = (currentTier.name === 'Celestial' || currentTier.name === 'Divine' || currentTier.name === 'Ascended')
        ? currentTier.name.toUpperCase()
        : currentTier.name;
    const fullTitle = `${currentTier.color}${displayName}${romanLevel}`;

    return {
        name: currentTier.name,
        color: currentTier.color,
        level: level,
        fullTitle: fullTitle,
        bold: currentTier.bold || false
    };
}

// Determine tier type based on game mode
function getTierType(mode) {
    const modeKey = mode.toLowerCase();

    // Overall uses 2x scaling
    if (modeKey === 'overall') {
        return 'overall';
    }

    // Halved modes: bridge, parkour, boxing, nodebuff, megawalls
    if (modeKey.includes('bridge') ||
        modeKey.includes('parkour') ||
        modeKey.includes('boxing') ||
        modeKey.includes('nodebuff') ||
        modeKey.includes('megawalls') ||
        modeKey.includes('mw')) {
        return 'halved';
    }

    // All other modes use standard scaling
    return 'standard';
}

// Format player rank from Hypixel API data
function formatRank(player) {
    if (player.prefix) return player.prefix;
    if (player.rank && player.rank !== 'NORMAL') {
        const rankColors = {
            'ADMIN': '§c[ADMIN]',
            'MODERATOR': '§2[MOD]',
            'HELPER': '§9[HELPER]',
            'YOUTUBER': '§c[§fYOUTUBE§c]'
        };
        return rankColors[player.rank] || `§c[${player.rank}]`;
    }
    if (player.monthlyPackageRank && player.monthlyPackageRank !== 'NONE') {
        // Get custom plus color for MVP++ (check both rankPlusColor and monthlyRankColor)
        // MVP++ uses GOLD/ORANGE brackets (§6), not light blue
        const plusColorMap = {
            'RED': '§c',
            'GOLD': '§6',
            'GREEN': '§a',
            'YELLOW': '§e',
            'LIGHT_PURPLE': '§d',
            'WHITE': '§f',
            'BLUE': '§9',
            'DARK_GREEN': '§2',
            'DARK_RED': '§4',
            'DARK_AQUA': '§3',
            'DARK_PURPLE': '§5',
            'DARK_GRAY': '§8',
            'BLACK': '§0',
            'DARK_BLUE': '§1',
            'AQUA': '§b'
        };
        // Check rankPlusColor first, then monthlyRankColor
        const colorKey = player.rankPlusColor || player.monthlyRankColor;
        const plusColor = plusColorMap[colorKey] || '§c';
        return `§6[MVP${plusColor}++§6] `;
    }
    if (player.newPackageRank) {
        // MVP+ uses custom + color from rankPlusColor
        if (player.newPackageRank === 'MVP_PLUS') {
            const plusColorMap = {
                'RED': '§c',
                'GOLD': '§6',
                'GREEN': '§a',
                'YELLOW': '§e',
                'LIGHT_PURPLE': '§d',
                'WHITE': '§f',
                'BLUE': '§9',
                'DARK_GREEN': '§2',
                'DARK_RED': '§4',
                'DARK_AQUA': '§3',
                'DARK_PURPLE': '§5',
                'DARK_GRAY': '§8',
                'BLACK': '§0',
                'DARK_BLUE': '§1',
                'AQUA': '§b'
            };
            const plusColor = plusColorMap[player.rankPlusColor] || '§c';
            return `§b[MVP${plusColor}+§b] `;
        }

        const packageRanks = {
            'MVP': '§b[MVP] ',
            'VIP_PLUS': '§a[VIP§6+§a] ',
            'VIP': '§a[VIP] '
        };
        return packageRanks[player.newPackageRank] || '';
    }
    return ''; // Default empty (no rank)
}

// Calculate WLR
function calculateWLR(wins, losses) {
    if (losses === 0) return wins > 0 ? wins.toFixed(2) : '0.00';
    return (wins / losses).toFixed(2);
}

// Format number with commas
function formatNumber(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Get stats for a specific gamemode
function getGamemodeStats(duels, mode) {
    const stats = {
        wins: 0,
        losses: 0,
        wlr: '0.00',
        ws: 0,
        bws: 0
    };

    const m = mode.toLowerCase();

    // Overall duels
    if (m === 'overall') {
        stats.wins = duels.wins || 0;
        stats.losses = duels.losses || 0;
        stats.ws = duels.current_winstreak || 0;
        stats.bws = duels.best_overall_winstreak || 0;
    }
    // Bridge modes
    else if (m === 'bridge' || m === 'bridge_overall') {
        stats.wins = (duels.bridge_duel_wins || 0) + (duels.bridge_doubles_wins || 0) +
                    (duels.bridge_four_wins || 0) + (duels.bridge_threes_wins || 0) +
                    (duels.bridge_2v2v2v2_wins || 0);
        stats.losses = (duels.bridge_duel_losses || 0) + (duels.bridge_doubles_losses || 0) +
                      (duels.bridge_four_losses || 0) + (duels.bridge_threes_losses || 0) +
                      (duels.bridge_2v2v2v2_losses || 0);
        stats.ws = duels.current_bridge_winstreak || 0;
        stats.bws = duels.best_bridge_winstreak || 0;
    }
    else if (m === 'bridge1' || m === 'bridge_solo' || m === 'bridge_duel') {
        stats.wins = duels.bridge_duel_wins || 0;
        stats.losses = duels.bridge_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_bridge_duel || 0;
        stats.bws = duels.best_winstreak_mode_bridge_duel || 0;
    }
    else if (m === 'bridge2' || m === 'bridge_doubles') {
        stats.wins = duels.bridge_doubles_wins || 0;
        stats.losses = duels.bridge_doubles_losses || 0;
        stats.ws = duels.current_winstreak_mode_bridge_doubles || 0;
        stats.bws = duels.best_winstreak_mode_bridge_doubles || 0;
    }
    else if (m === 'bridge3' || m === 'bridge_3v3' || m === 'bridge_threes') {
        stats.wins = duels.bridge_threes_wins || 0;
        stats.losses = duels.bridge_threes_losses || 0;
        stats.ws = duels.current_winstreak_mode_bridge_threes || 0;
        stats.bws = duels.best_winstreak_mode_bridge_threes || 0;
    }
    else if (m === 'bridge4' || m === 'bridge_teams' || m === 'bridge_four') {
        stats.wins = duels.bridge_four_wins || 0;
        stats.losses = duels.bridge_four_losses || 0;
        stats.ws = duels.current_winstreak_mode_bridge_four || 0;
        stats.bws = duels.best_winstreak_mode_bridge_four || 0;
    }
    // UHC modes
    else if (m === 'uhc' || m === 'uhc_overall') {
        stats.wins = (duels.uhc_duel_wins || 0) + (duels.uhc_doubles_wins || 0) +
                    (duels.uhc_four_wins || 0) + (duels.uhc_meetup_wins || 0);
        stats.losses = (duels.uhc_duel_losses || 0) + (duels.uhc_doubles_losses || 0) +
                      (duels.uhc_four_losses || 0) + (duels.uhc_meetup_losses || 0);
        stats.ws = duels.current_uhc_winstreak || 0;
        stats.bws = duels.best_uhc_winstreak || 0;
    }
    else if (m === 'uhc1' || m === 'uhc_duel' || m === 'uhc_solo') {
        stats.wins = duels.uhc_duel_wins || 0;
        stats.losses = duels.uhc_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_uhc_duel || 0;
        stats.bws = duels.best_winstreak_mode_uhc_duel || 0;
    }
    else if (m === 'uhc2' || m === 'uhc_doubles') {
        stats.wins = duels.uhc_doubles_wins || 0;
        stats.losses = duels.uhc_doubles_losses || 0;
        stats.ws = duels.current_winstreak_mode_uhc_doubles || 0;
        stats.bws = duels.best_winstreak_mode_uhc_doubles || 0;
    }
    else if (m === 'uhc4' || m === 'uhc_teams' || m === 'uhc_four') {
        stats.wins = duels.uhc_four_wins || 0;
        stats.losses = duels.uhc_four_losses || 0;
        stats.ws = duels.current_winstreak_mode_uhc_four || 0;
        stats.bws = duels.best_winstreak_mode_uhc_four || 0;
    }
    else if (m === 'uhcdm' || m === 'uhc_deathmatch' || m === 'uhc_meetup') {
        stats.wins = duels.uhc_meetup_wins || 0;
        stats.losses = duels.uhc_meetup_losses || 0;
        stats.ws = duels.current_winstreak_mode_uhc_meetup || 0;
        stats.bws = duels.best_winstreak_mode_uhc_meetup || 0;
    }
    // Other 1v1 modes
    else if (m === 'sumo' || m === 'sumo_duel') {
        stats.wins = duels.sumo_duel_wins || 0;
        stats.losses = duels.sumo_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_sumo_duel || 0;
        stats.bws = duels.best_winstreak_mode_sumo_duel || 0;
    }
    else if (m === 'classic' || m === 'classic_overall') {
        stats.wins = (duels.classic_duel_wins || 0) + (duels.classic_doubles_wins || 0);
        stats.losses = (duels.classic_duel_losses || 0) + (duels.classic_doubles_losses || 0);
        stats.ws = duels.current_classic_winstreak || 0;
        stats.bws = duels.best_classic_winstreak || 0;
    }
    else if (m === 'classic1' || m === 'classic_duel' || m === 'classic_solo') {
        stats.wins = duels.classic_duel_wins || 0;
        stats.losses = duels.classic_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_classic_duel || 0;
        stats.bws = duels.best_winstreak_mode_classic_duel || 0;
    }
    else if (m === 'sw' || m === 'sw_overall' || m === 'skywars' || m === 'skywars_overall') {
        stats.wins = (duels.sw_duel_wins || 0) + (duels.sw_doubles_wins || 0);
        stats.losses = (duels.sw_duel_losses || 0) + (duels.sw_doubles_losses || 0);
        stats.ws = duels.current_sw_winstreak || 0;
        stats.bws = duels.best_sw_winstreak || 0;
    }
    else if (m === 'sw1' || m === 'sw_duel' || m === 'sw_solo' || m === 'skywars_duel' || m === 'skywars_solo') {
        stats.wins = duels.sw_duel_wins || 0;
        stats.losses = duels.sw_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_sw_duel || 0;
        stats.bws = duels.best_winstreak_mode_sw_duel || 0;
    }
    else if (m === 'bow' || m === 'bow_duel') {
        stats.wins = duels.bow_duel_wins || 0;
        stats.losses = duels.bow_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_bow_duel || 0;
        stats.bws = duels.best_winstreak_mode_bow_duel || 0;
    }
    else if (m === 'blitz' || m === 'blitz_duel') {
        stats.wins = duels.blitz_duel_wins || 0;
        stats.losses = duels.blitz_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_blitz_duel || 0;
        stats.bws = duels.best_winstreak_mode_blitz_duel || 0;
    }
    else if (m === 'op' || m === 'op_overall') {
        stats.wins = (duels.op_duel_wins || 0) + (duels.op_doubles_wins || 0);
        stats.losses = (duels.op_duel_losses || 0) + (duels.op_doubles_losses || 0);
        stats.ws = duels.current_op_winstreak || 0;
        stats.bws = duels.best_op_winstreak || 0;
    }
    else if (m === 'op1' || m === 'op_duel' || m === 'op_solo') {
        stats.wins = duels.op_duel_wins || 0;
        stats.losses = duels.op_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_op_duel || 0;
        stats.bws = duels.best_winstreak_mode_op_duel || 0;
    }
    else if (m === 'mw' || m === 'mw_duel' || m === 'megawalls' || m === 'mega_walls') {
        stats.wins = duels.mw_duel_wins || 0;
        stats.losses = duels.mw_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_mw_duel || 0;
        stats.bws = duels.best_winstreak_mode_mw_duel || 0;
    }
    else if (m === 'boxing' || m === 'boxing_duel') {
        stats.wins = duels.boxing_duel_wins || 0;
        stats.losses = duels.boxing_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_boxing_duel || 0;
        stats.bws = duels.best_winstreak_mode_boxing_duel || 0;
    }
    else if (m === 'nodebuff' || m === 'nodebuff_duel' || m === 'no_debuff') {
        stats.wins = duels.potion_duel_wins || 0;
        stats.losses = duels.potion_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_potion_duel || 0;
        stats.bws = duels.best_winstreak_mode_potion_duel || 0;
    }
    else if (m === 'combo' || m === 'combo_duel') {
        stats.wins = duels.combo_duel_wins || 0;
        stats.losses = duels.combo_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_combo_duel || 0;
        stats.bws = duels.best_winstreak_mode_combo_duel || 0;
    }
    else if (m === 'parkour' || m === 'parkour_duel') {
        stats.wins = duels.parkour_eight_wins || 0;
        stats.losses = duels.parkour_eight_losses || 0;
        stats.ws = duels.current_winstreak_mode_parkour_eight || 0;
        stats.bws = duels.best_winstreak_mode_parkour_eight || 0;
    }
    else if (m === 'quake' || m === 'quake_duel') {
        stats.wins = duels.quake_duel_wins || 0;
        stats.losses = duels.quake_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_quake_duel || 0;
        stats.bws = duels.best_winstreak_mode_quake_duel || 0;
    }
    else if (m === 'spleef' || m === 'spleef_duel') {
        stats.wins = duels.spleef_duel_wins || 0;
        stats.losses = duels.spleef_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_spleef_duel || 0;
        stats.bws = duels.best_winstreak_mode_spleef_duel || 0;
    }
    else if (m === 'bowspleef' || m === 'bow_spleef' || m === 'bowspleef_duel') {
        stats.wins = duels.bowspleef_duel_wins || 0;
        stats.losses = duels.bowspleef_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_bowspleef_duel || 0;
        stats.bws = duels.best_winstreak_mode_bowspleef_duel || 0;
    }
    else if (m === 'arena' || m === 'duel_arena' || m === 'duels_arena') {
        stats.wins = duels.duel_arena_wins || 0;
        stats.losses = duels.duel_arena_losses || 0;
        stats.ws = duels.current_winstreak_mode_duel_arena || 0;
        stats.bws = duels.best_winstreak_mode_duel_arena || 0;
    }
    else if (m === 'bedwars' || m === 'bedwars_duel' || m === 'bw' || m === 'bw_duel') {
        stats.wins = duels.bedwars_duel_wins || 0;
        stats.losses = duels.bedwars_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_bedwars_duel || 0;
        stats.bws = duels.best_winstreak_mode_bedwars_duel || 0;
    }
    else if (m === 'bedrush' || m === 'bed_rush' || m === 'bedrush_duel') {
        stats.wins = duels.bedrush_duel_wins || 0;
        stats.losses = duels.bedrush_duel_losses || 0;
        stats.ws = duels.current_winstreak_mode_bedrush_duel || 0;
        stats.bws = duels.best_winstreak_mode_bedrush_duel || 0;
    }
    // Doubles modes
    else if (m === 'classic2' || m === 'classic_doubles') {
        stats.wins = duels.classic_doubles_wins || 0;
        stats.losses = duels.classic_doubles_losses || 0;
        stats.ws = duels.current_winstreak_mode_classic_doubles || 0;
        stats.bws = duels.best_winstreak_mode_classic_doubles || 0;
    }
    else if (m === 'sw2' || m === 'sw_doubles' || m === 'skywars_doubles') {
        stats.wins = duels.sw_doubles_wins || 0;
        stats.losses = duels.sw_doubles_losses || 0;
        stats.ws = duels.current_winstreak_mode_sw_doubles || 0;
        stats.bws = duels.best_winstreak_mode_sw_doubles || 0;
    }
    else if (m === 'op2' || m === 'op_doubles') {
        stats.wins = duels.op_doubles_wins || 0;
        stats.losses = duels.op_doubles_losses || 0;
        stats.ws = duels.current_winstreak_mode_op_doubles || 0;
        stats.bws = duels.best_winstreak_mode_op_doubles || 0;
    }
    // Default to overall
    else {
        stats.wins = duels.wins || 0;
        stats.losses = duels.losses || 0;
        stats.ws = duels.current_winstreak || 0;
        stats.bws = duels.best_overall_winstreak || 0;
    }

    stats.wlr = calculateWLR(stats.wins, stats.losses);
    return stats;
}

// Get parent gamemode for title calculation (sub-gamemodes use parent stats for title)
function getParentGamemode(mode) {
    const modeKey = mode.toLowerCase();

    // Bridge sub-gamemodes use overall bridge stats for title
    if (modeKey === 'bridge1' || modeKey === 'bridge_solo' || modeKey === 'bridge_duel' ||
        modeKey === 'bridge2' || modeKey === 'bridge_doubles' ||
        modeKey === 'bridge3' || modeKey === 'bridge_3v3' || modeKey === 'bridge_threes' ||
        modeKey === 'bridge4' || modeKey === 'bridge_teams' || modeKey === 'bridge_four') {
        return 'bridge';
    }

    // UHC sub-gamemodes use overall UHC stats for title
    if (modeKey === 'uhc1' || modeKey === 'uhc_duel' || modeKey === 'uhc_solo' ||
        modeKey === 'uhc2' || modeKey === 'uhc_doubles' ||
        modeKey === 'uhc4' || modeKey === 'uhc_teams' || modeKey === 'uhc_four' ||
        modeKey === 'uhcdm' || modeKey === 'uhc_deathmatch' || modeKey === 'uhc_meetup') {
        return 'uhc';
    }

    // Classic sub-gamemodes use overall classic stats for title
    if (modeKey === 'classic1' || modeKey === 'classic_duel' || modeKey === 'classic_solo' ||
        modeKey === 'classic2' || modeKey === 'classic_doubles') {
        return 'classic';
    }

    // SkyWars sub-gamemodes use overall SW stats for title
    if (modeKey === 'sw1' || modeKey === 'sw_duel' || modeKey === 'sw_solo' ||
        modeKey === 'skywars_duel' || modeKey === 'skywars_solo' ||
        modeKey === 'sw2' || modeKey === 'sw_doubles' || modeKey === 'skywars_doubles') {
        return 'sw';
    }

    // OP sub-gamemodes use overall OP stats for title
    if (modeKey === 'op1' || modeKey === 'op_duel' || modeKey === 'op_solo' ||
        modeKey === 'op2' || modeKey === 'op_doubles') {
        return 'op';
    }

    // All other modes use themselves
    return mode;
}

// Get gamemode prefix for title display (e.g., "Bridge" for bridge modes, null for overall)
function getGamemodePrefix(mode) {
    const modeKey = mode.toLowerCase();

    // Overall duels has no prefix
    if (modeKey === 'overall') {
        return null;
    }

    // Bridge modes
    if (modeKey.includes('bridge')) {
        return 'Bridge';
    }

    // UHC modes
    if (modeKey === 'uhc' || modeKey === 'uhc_overall' || modeKey === 'uhc1' || modeKey === 'uhc_duel' || modeKey === 'uhc_solo' ||
        modeKey === 'uhc2' || modeKey === 'uhc_doubles' ||
        modeKey === 'uhc4' || modeKey === 'uhc_teams' || modeKey === 'uhc_four' ||
        modeKey === 'uhcdm' || modeKey === 'uhc_deathmatch' || modeKey === 'uhc_meetup') {
        return 'UHC';
    }

    // Classic modes
    if (modeKey === 'classic' || modeKey === 'classic_overall' || modeKey === 'classic1' || modeKey === 'classic_duel' || modeKey === 'classic_solo' ||
        modeKey === 'classic2' || modeKey === 'classic_doubles') {
        return 'Classic';
    }

    // SkyWars modes
    if (modeKey === 'sw' || modeKey === 'sw_overall' || modeKey === 'sw1' || modeKey === 'sw_duel' || modeKey === 'sw_solo' ||
        modeKey === 'skywars' || modeKey === 'skywars_overall' || modeKey === 'skywars_duel' || modeKey === 'skywars_solo' ||
        modeKey === 'sw2' || modeKey === 'sw_doubles' || modeKey === 'skywars_doubles') {
        return 'SkyWars';
    }

    // OP modes
    if (modeKey === 'op' || modeKey === 'op_overall' || modeKey === 'op1' || modeKey === 'op_duel' || modeKey === 'op_solo' ||
        modeKey === 'op2' || modeKey === 'op_doubles') {
        return 'OP';
    }

    // Other specific modes
    if (modeKey === 'sumo' || modeKey === 'sumo_duel') return 'Sumo';
    if (modeKey === 'bow' || modeKey === 'bow_duel') return 'Bow';
    if (modeKey === 'blitz' || modeKey === 'blitz_duel') return 'Blitz';
    if (modeKey === 'mw' || modeKey === 'mw_duel' || modeKey === 'megawalls' || modeKey === 'mega_walls') return 'MegaWalls';
    if (modeKey === 'boxing' || modeKey === 'boxing_duel') return 'Boxing';
    if (modeKey === 'nodebuff' || modeKey === 'nodebuff_duel' || modeKey === 'no_debuff') return 'NoDebuff';
    if (modeKey === 'combo' || modeKey === 'combo_duel') return 'Combo';
    if (modeKey === 'parkour' || modeKey === 'parkour_duel') return 'Parkour';
    if (modeKey === 'quake' || modeKey === 'quake_duel') return 'Quake';
    if (modeKey === 'spleef' || modeKey === 'spleef_duel') return 'Spleef';
    if (modeKey === 'bowspleef' || modeKey === 'bow_spleef' || modeKey === 'bowspleef_duel') return 'BowSpleef';
    if (modeKey === 'arena' || modeKey === 'duel_arena' || modeKey === 'duels_arena') return 'Arena';
    if (modeKey === 'bedwars' || modeKey === 'bedwars_duel' || modeKey === 'bw' || modeKey === 'bw_duel') return 'BedWars';
    if (modeKey === 'bedrush' || modeKey === 'bed_rush' || modeKey === 'bedrush_duel') return 'BedRush';

    // Default: no prefix
    return null;
}

// Format gamemode display name
function getGamemodeDisplayName(mode) {
    const modeMap = {
        'overall': 'Overall Duels',
        'bridge': 'Bridge Overall',
        'bridge1': 'Bridge Solo',
        'bridge_solo': 'Bridge Solo',
        'bridge_duel': 'Bridge Solo',
        'bridge2': 'Bridge Doubles',
        'bridge_doubles': 'Bridge Doubles',
        'bridge3': 'Bridge 3v3',
        'bridge_3v3': 'Bridge 3v3',
        'bridge_threes': 'Bridge 3v3',
        'bridge4': 'Bridge Teams',
        'bridge_teams': 'Bridge Teams',
        'bridge_four': 'Bridge Teams',
        'uhc': 'UHC Overall',
        'uhc_overall': 'UHC Overall',
        'uhc1': 'UHC Solo',
        'uhc_duel': 'UHC Solo',
        'uhc_solo': 'UHC Solo',
        'uhc2': 'UHC Doubles',
        'uhc_doubles': 'UHC Doubles',
        'uhc4': 'UHC Teams',
        'uhc_teams': 'UHC Teams',
        'uhc_four': 'UHC Teams',
        'uhcdm': 'UHC Deathmatch',
        'uhc_deathmatch': 'UHC Deathmatch',
        'uhc_meetup': 'UHC Deathmatch',
        'sumo': 'Sumo',
        'sumo_duel': 'Sumo',
        'classic': 'Classic Overall',
        'classic_overall': 'Classic Overall',
        'classic1': 'Classic Solo',
        'classic_duel': 'Classic Solo',
        'classic_solo': 'Classic Solo',
        'classic2': 'Classic Doubles',
        'classic_doubles': 'Classic Doubles',
        'sw': 'SkyWars Overall',
        'sw_overall': 'SkyWars Overall',
        'sw1': 'SkyWars Solo',
        'sw_duel': 'SkyWars Solo',
        'sw_solo': 'SkyWars Solo',
        'skywars': 'SkyWars Overall',
        'skywars_overall': 'SkyWars Overall',
        'skywars_duel': 'SkyWars Solo',
        'skywars_solo': 'SkyWars Solo',
        'sw2': 'SkyWars Doubles',
        'sw_doubles': 'SkyWars Doubles',
        'skywars_doubles': 'SkyWars Doubles',
        'bow': 'Bow',
        'bow_duel': 'Bow',
        'blitz': 'Blitz',
        'blitz_duel': 'Blitz',
        'op': 'OP Overall',
        'op_overall': 'OP Overall',
        'op1': 'OP Solo',
        'op_duel': 'OP Solo',
        'op_solo': 'OP Solo',
        'op2': 'OP Doubles',
        'op_doubles': 'OP Doubles',
        'mw': 'MegaWalls',
        'mw_duel': 'MegaWalls',
        'megawalls': 'MegaWalls',
        'mega_walls': 'MegaWalls',
        'boxing': 'Boxing',
        'boxing_duel': 'Boxing',
        'nodebuff': 'NoDebuff',
        'nodebuff_duel': 'NoDebuff',
        'no_debuff': 'NoDebuff',
        'combo': 'Combo',
        'combo_duel': 'Combo',
        'parkour': 'Parkour',
        'parkour_duel': 'Parkour',
        'quake': 'Quake',
        'quake_duel': 'Quake',
        'spleef': 'Spleef',
        'spleef_duel': 'Spleef',
        'bowspleef': 'BowSpleef',
        'bow_spleef': 'BowSpleef',
        'bowspleef_duel': 'BowSpleef',
        'arena': 'Duel Arena',
        'duel_arena': 'Duel Arena',
        'duels_arena': 'Duel Arena',
        'bedwars': 'BedWars',
        'bedwars_duel': 'BedWars',
        'bw': 'BedWars',
        'bw_duel': 'BedWars',
        'bedrush': 'Bed Rush',
        'bed_rush': 'Bed Rush',
        'bedrush_duel': 'Bed Rush'
    };
    return modeMap[mode.toLowerCase()] || 'Overall Duels';
}

// Check if a gamemode is valid
function isValidGamemode(mode) {
    const m = mode.toLowerCase();
    const validModes = [
        'overall',
        'bridge', 'bridge_overall',
        'bridge1', 'bridge_solo', 'bridge_duel',
        'bridge2', 'bridge_doubles',
        'bridge3', 'bridge_3v3', 'bridge_threes',
        'bridge4', 'bridge_teams', 'bridge_four',
        'uhc', 'uhc_overall',
        'uhc1', 'uhc_duel', 'uhc_solo',
        'uhc2', 'uhc_doubles',
        'uhc4', 'uhc_teams', 'uhc_four',
        'uhcdm', 'uhc_deathmatch', 'uhc_meetup',
        'sw', 'sw_overall', 'sw1', 'sw_duel', 'sw_solo', 'skywars', 'skywars_overall', 'skywars_duel', 'skywars_solo',
        'sw2', 'sw_doubles', 'skywars_doubles',
        'classic', 'classic_overall', 'classic1', 'classic_duel', 'classic_solo',
        'classic2', 'classic_doubles',
        'op', 'op_overall', 'op1', 'op_duel', 'op_solo',
        'op2', 'op_doubles',
        'sumo', 'sumo_duel',
        'bow', 'bow_duel',
        'blitz', 'blitz_duel',
        'mw', 'mw_duel', 'megawalls', 'mega_walls',
        'boxing', 'boxing_duel',
        'nodebuff', 'nodebuff_duel', 'no_debuff',
        'combo', 'combo_duel',
        'parkour', 'parkour_duel',
        'quake', 'quake_duel',
        'spleef', 'spleef_duel',
        'bowspleef', 'bow_spleef', 'bowspleef_duel',
        'arena', 'duel_arena', 'duels_arena',
        'bedwars', 'bedwars_duel', 'bw', 'bw_duel',
        'bedrush', 'bed_rush', 'bedrush_duel'
    ];
    return validModes.includes(m);
}

module.exports = {
    getTitle,
    getTierType,
    formatRank,
    calculateWLR,
    formatNumber,
    getGamemodeStats,
    getGamemodeDisplayName,
    getParentGamemode,
    getGamemodePrefix,
    isValidGamemode
};
