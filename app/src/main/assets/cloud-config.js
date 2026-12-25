// A page opened from this computer (tests, previews) must never write into the
// real shared records, so sharing is off there unless the server is local too.
globalThis.WordvilleSharingAllowed = url =>
 !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || new URL(url).origin === location.origin;
// Public project identifier and publishable key; never add a service-role key here.
globalThis.WordvilleCloudConfig = Object.freeze({
 url: 'https://tvqzgyxsyuxiesplfyyg.supabase.co',
 publishableKey: 'sb_publishable_Euu6tldKTS9KKDNCsGpzzQ_AtqUXCuD',
 bucket: 'wordville-images',
 // Shared memory images: every app user can see, add and hide them, signed in or not.
 sharedBucket: 'wordville-shared'
});
