import path from 'node:path';
import { createHash } from 'node:crypto';

// Pure planning only: no filesystem creation, process launch or endpoint access.
export const ROOT = path.win32.resolve(process.env.LIVEFLOW_G14_ROOT || path.join(process.cwd(), '..', 'LiveFlow-Edge-G14Y'));
export const EDGE = process.env.LIVEFLOW_EDGE_EXECUTABLE || path.win32.join(process.env['PROGRAMFILES(X86)'] || process.env.ProgramFiles || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe');
export const PROFILE = 'Profile 1';
const normalized = p => path.win32.resolve(p).toLowerCase();
const overlaps = (a, b) => a === b || a.startsWith(b + '\\') || b.startsWith(a + '\\');
export const fingerprint = value => createHash('sha256').update(value).digest('hex');
export function qualifyIsolatedRoot({ root, rootExists, parentExists, parentOwned,
    ancestorReparsePoint, productRoot, forbiddenRoots = [] } = {}) {
    if (typeof root !== 'string' || !path.win32.isAbsolute(root) || normalized(root) !== normalized(ROOT))
        throw Error('UNQUALIFIED_ROOT');
    if (rootExists !== false) throw Error('ROOT_EXISTS_OR_UNKNOWN');
    if (parentExists !== true || parentOwned !== true || ancestorReparsePoint !== false)
        throw Error('ROOT_OWNERSHIP_UNQUALIFIED');
    if (typeof productRoot !== 'string' || !forbiddenRoots.length ||
        [productRoot, ...forbiddenRoots].some(p => typeof p !== 'string' || !path.win32.isAbsolute(p) || overlaps(normalized(root), normalized(p))))
        throw Error('SHARED_OR_PROTECTED_ROOT');
    return Object.freeze({ root: ROOT, profile: PROFILE, existingDataReused: false });
}
export function launcherConfiguration({ plan, executableSHA256, executableVersion } = {}) {
    if (plan?.root !== ROOT || plan?.profile !== PROFILE || plan?.existingDataReused !== false ||
        !/^[0-9a-f]{64}$/.test(executableSHA256 || '') || typeof executableVersion !== 'string')
        throw Error('UNQUALIFIED_LAUNCHER');
    return Object.freeze({ schema: 'LIVEFLOW_ISOLATED_EDGE_G14Y_V1', autoStart: false,
        startupApproved: false, executable: EDGE, executableSHA256, executableVersion,
        userDataRoot: ROOT, profileDirectory: PROFILE,
        arguments: Object.freeze(['--user-data-dir=' + ROOT, '--profile-directory=' + PROFILE,
            '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', '--disable-sync', '--no-first-run']),
        copiedProfileData: false, accountImportAllowed: false, profileSyncAllowed: false,
        requiredGates: Object.freeze(['DEDICATED_STARTUP_SECURITY_APPROVAL', 'SAME_HOST_RISK_DECISION', 'BROWSER_READY']) });
}
