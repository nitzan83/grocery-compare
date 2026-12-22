import SwiftUI

struct StoreCartFillerSheet: View {
    @ObservedObject var model: AppModel
    let session: StoreSession

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                StoreWebView(model: model, session: session)
                    .ignoresSafeArea(edges: .bottom)
                FillHUD(model: model, session: session)
            }
            .background(Color(red: 0.957, green: 0.945, blue: 0.918))
            .navigationTitle(StoreCatalog.hebrewName(for: session.storeID))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("סגירה") {
                        model.closeStoreSession()
                    }
                }
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "he"))
    }
}

private struct FillHUD: View {
    @ObservedObject var model: AppModel
    let session: StoreSession

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if session.job == nil {
                Text("התחברו פעם אחת באתר החנות. הסיסמה נשארת במכשיר.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } else {
                Text(model.fillProgress.hudTitle)
                    .font(.headline)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if model.fillProgress.total > 0, !model.fillProgress.finished {
                    Text("נוספו \(model.fillProgress.added) · דולגו \(model.fillProgress.skipped)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                HStack(spacing: 8) {
                    if model.fillProgress.finished {
                        EmptyView()
                    } else if model.fillProgress.paused {
                        Button("המשך מילוי") {
                            model.resumeFill()
                        }
                        .buttonStyle(.borderedProminent)
                        Button("עצירה") {
                            model.stopFill()
                        }
                        .buttonStyle(.bordered)
                    } else {
                        Button("השהיה") {
                            model.pauseFill()
                        }
                        .buttonStyle(.bordered)
                        Button("עצירה") {
                            model.stopFill()
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.ultraThinMaterial)
    }
}
