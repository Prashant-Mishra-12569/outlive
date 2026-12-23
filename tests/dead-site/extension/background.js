// A full tab, not a popup: a popup closes when the fingerprint window opens.
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'rescue.html' }));
