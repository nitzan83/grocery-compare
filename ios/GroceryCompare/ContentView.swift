import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var model: AppModel
    @State private var selectedTab = 0

    var body: some View {
        TabView(selection: $selectedTab) {
            compareTab
                .tabItem {
                    Label("השוואה", systemImage: "cart")
                }
                .tag(0)

            storesTab
                .tabItem {
                    Label("חנויות", systemImage: "building.2")
                }
                .tag(1)
        }
        .tint(Color(red: 0.059, green: 0.420, blue: 0.298))
        .fullScreenCover(item: storeSessionBinding) { session in
            StoreCartFillerSheet(model: model, session: session)
        }
    }

    private var storeSessionBinding: Binding<StoreSession?> {
        Binding(
            get: { model.storeSession },
            set: { newValue in
                if newValue == nil {
                    model.closeStoreSession()
                }
            }
        )
    }

    private var compareTab: some View {
        NavigationStack {
            GroceryCompareWebView(model: model)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle("השוואת סל")
                .navigationBarTitleDisplayMode(.inline)
                .overlay(alignment: .bottom) {
                    if let error = model.compareLoadError {
                        Text(error)
                            .font(.footnote)
                            .padding(10)
                            .background(.ultraThinMaterial)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .padding()
                    }
                }
        }
    }

    private var storesTab: some View {
        NavigationStack {
            List(StoreCatalog.fillableStoreIDs, id: \.self) { storeID in
                Button {
                    model.openStoreHome(storeID)
                } label: {
                    HStack {
                        Text(StoreCatalog.hebrewName(for: storeID))
                            .foregroundStyle(.primary)
                        Spacer()
                        Text("התחברות")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("חנויות")
            .safeAreaInset(edge: .bottom) {
                Text("ההתחברות נשמרת במכשיר בלבד. Grocery Compare לא שולח סיסמאות לשרת.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding()
                    .frame(maxWidth: .infinity)
                    .background(.ultraThinMaterial)
            }
        }
    }
}
