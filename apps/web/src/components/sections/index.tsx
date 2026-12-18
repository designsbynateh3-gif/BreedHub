"use client";
import FeedSection from "./feed";
import DiscoverSection from "./discover";
import MarketplaceSection from "./marketplace";
import BreedsSection from "./breeds";
import BreedMatchSection from "./breedmatch";
import MessagesSection from "./messages";
import InquiriesSection from "./inquiries";
import NotificationsSection from "./notifications";
import SavedSection from "./saved";
import ProfileSection from "./profile";
import SettingsSection from "./settings";
import BreederCenter from "./breeder";
import AmbassadorCenter from "./ambassador";
import AdminCenter from "./admin";

export default function SectionsRouter({ section }: { section: string }) {
  switch (section) {
    case "feed":
      return <FeedSection />;
    case "discover":
      return <DiscoverSection />;
    case "breeds":
      return <BreedsSection />;
    case "marketplace":
      return <MarketplaceSection />;
    case "breedmatch":
      return <BreedMatchSection />;
    case "messages":
      return <MessagesSection />;
    case "inquiries":
      return <InquiriesSection />;
    case "notifications":
      return <NotificationsSection />;
    case "saved":
      return <SavedSection />;
    case "profile":
      return <ProfileSection />;
    case "settings":
      return <SettingsSection />;
    case "breeder-center":
      return <BreederCenter />;
    case "ambassador-center":
      return <AmbassadorCenter />;
    case "admin-center":
      return <AdminCenter />;
    default:
      return <FeedSection />;
  }
}