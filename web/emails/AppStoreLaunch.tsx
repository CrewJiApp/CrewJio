import { CrewJioLayout, H1, P, CTA, Divider, SignOff } from "./components/CrewJioLayout";
import { APP_STORE_URL } from "../src/lib/site";

/**
 * Sent once to the waitlist when the app is on the App Store.
 * Subject: "CrewJio is on the App Store ✈️"
 */
type Props = {
  firstName?: string;
  unsubscribeUrl: string;
};

export default function AppStoreLaunch({ firstName = "there", unsubscribeUrl }: Props) {
  return (
    <CrewJioLayout
      preview="You joined the waitlist. CrewJio is now on the App Store."
      unsubscribeUrl={unsubscribeUrl}
    >
      <H1>Hi {firstName}, CrewJio is out ✈️</H1>
      <P>
        You joined our waitlist, and CrewJio is now on the App Store. Thank you for waiting.
      </P>
      <P>
        Screenshot your roster and we read it for you, add your crew with an invite code, and see the days you&apos;re
        all home and rested. Your partner can follow along too.
      </P>
      <CTA href={APP_STORE_URL}>Get CrewJio on the App Store</CTA>
      <Divider />
      <P>
        <strong style={{ color: "#EEF2F7" }}>On Android?</strong> The Play Store version is coming soon. Reply to this
        email and we&apos;ll tell you the moment it&apos;s ready.
      </P>
      <P>Questions or ideas? Just reply. We read everything.</P>
      <SignOff />
    </CrewJioLayout>
  );
}

AppStoreLaunch.PreviewProps = {
  firstName: "Sarah",
  unsubscribeUrl: "https://crewjio.com/unsubscribe?t=preview",
} satisfies Props;
